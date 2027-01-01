import type { Effect, EquipSlot, GameState, LogEntry, LogStyle, StatDef } from './types';
import type { ContentRegistry } from './Registry';
import type { EventBus } from './EventBus';
import type { StateStore } from './StateStore';
import { RNG } from './RNG';
import { evaluateCondition } from './ConditionEvaluator';
import { roundTo } from './numeric';
import { DEFAULT_PLAYER_NAME, normalizePlayerName } from './defaults';
import { ensureNpcRuntime, isNpcPermanentlyRemoved, refreshNpcRelationship } from './npc/state';
import { DEFAULT_WAKE_MINUTES, getForcedDressMorningWakeMinutes } from './npc/schedule';
import { practiceSpell } from './systems/spellMastery';
import { canonicalSpellId } from './systems/config';
import { AILIN_CARE_PROGRESS_FLAG, AILIN_CARE_TARGET, AILIN_READY_TO_WAKE_FLAG } from './systems/ailinCare';
import { addItemWithRouting } from './itemRouting';
import {
  applyAttitudeDelta,
  getAttitudeConfig,
  getAttitudeCounter,
  processAttitudeUnlockRules,
  setAttitudeCounter,
  setNpcAttitude,
  unlockNpcCapRuntime,
  type AttitudeCapId,
  type AttitudeChangeResult,
  type UnlockCapResult,
} from './relationship/AttitudeSystem';
import {
  NOAH_BAG_ITEM_ID,
  NOAH_BAG_STARTER_LOOT,
  getCorruptionGrowthMultiplier,
  mainPackFreeSlots,
  ownsItemAnywhere,
} from './equipment';
import { aggregateStacks, getEffectiveStorageSlots, storagePositionsFromSlots } from './itemStacks';
import { transferPartyPocketToStorage } from './partyPockets';
import { CRAFT_RECIPES } from './systems/config';
import { getPartyManaCostMultiplier, getPartySurvivalCostMultiplier } from './party';
import { beginPartnership, exposePartnership } from './relationship/PartnershipSystem';
import { academicSessionReason, completeAcademicSession } from './systems/academics';
import { FESTIVALS, festivalActivityReason, prepareFestivalActivity, completeFestivalActivity } from './systems/festivals';
import { handleRegionalEncounter } from './systems/regionalEncounters';
import { ensureWallet, STARTING_KRONER } from './economy';

export const MAX_LOG_ENTRIES = 300;

const RELATIONSHIP_RANK: Record<string, number> = {
  disliked: -1,
  stranger: 0,
  acquaintance: 1,
  friend: 2,
  close: 3,
  partner: 4,
  above_friend: 3,
  like: 4,
  adore: 4,
};


export type EffectHandler = (effect: Effect, runtime: EffectRuntime) => void;

export interface EffectRuntime {
  store: StateStore;
  bus: EventBus;
  reg: ContentRegistry;
  rng: RNG;
  appendLog(key: string, style: LogStyle, params?: Record<string, string | number>, beatStart?: boolean): LogEntry;
  /** 地点进入钩子：处理搜救、日程和阅读衔接。 */
  locationHooks?: { onEnterNode?(nodeId: string, prevNodeId: string): void };
}

export interface SimulationHooks {
  afterTimeElapsed?(minutes: number, finishesAction: boolean, exposure?: import('./types').TimeExposureContext): void;
  afterItemUsed?(): void;
  onEnterComa?(npcId: string): void;
  startCombat?(enemyId: string, initialDamage?: number, opts?: { distance?: 'far' | 'close'; poisePenalty?: number }): void;
  modifyLampFuel?(hours: number): void;
  modifyNoahCorruption?(delta: number, set?: number): void;
  onDayAdvance?(days: number): void;
}

/**
 * 效果执行器：纯数据驱动。
 * 每个 effect.type 对应一个处理器，支持外部通过 registerHandler 扩展新的效果类型，
 * 无需修改 switch 分支或 UI。
 */

export class EffectDispatcher {
  private handlers = new Map<string, EffectHandler>();
  locationHooks?: EffectRuntime['locationHooks'];
  /** 防止 useItem 效果递归触发自身 */
  private readonly activeItemUses = new Set<string>();
  /** 外部注入的世界模拟钩子（续航/诺亚污染/战斗启动） */
  simHooks: SimulationHooks = {};

  constructor(private readonly runtime: Omit<EffectRuntime, 'appendLog'> & { appendLog: EffectRuntime['appendLog'] }) {
    this.registerBuiltins();
  }

  registerHandler(type: string, handler: EffectHandler): void {
    this.handlers.set(type, handler);
  }

  dispatch(effects: readonly Effect[]): void {
    // 构造后注入的地点钩子 合入 runtime 传给处理器
    const rt = { ...this.runtime, locationHooks: this.locationHooks ?? this.runtime.locationHooks } as EffectRuntime;
    for (const effect of effects) {
      const handler = this.handlers.get(effect.type);
      if (!handler) throw new Error(`[EffectDispatcher] 未注册的效果类型: ${(effect as Effect).type}`);
      handler(effect, rt);
    }
  }

  dispatchOne(effect: Effect): void {
    this.dispatch([effect]);
  }

  private registerBuiltins(): void {
    this.registerHandler('revealWallet', (_raw, rt) => {
      rt.store.mutate(s => { ensureWallet(s).revealed = true; });
    });
    this.registerHandler('modifyMoney', (raw, rt) => {
      const { delta } = raw as Extract<Effect, { type: 'modifyMoney' }>;
      const balance = (rt.store.getState().wallet?.balance ?? STARTING_KRONER) + delta;
      if (!Number.isSafeInteger(balance) || balance < 0) throw new Error('克朗余额不足或金额无效');
      rt.store.mutate(s => { ensureWallet(s).balance = balance; });
    });
    this.registerHandler('regionalEncounter', (raw, rt) => {
      handleRegionalEncounter(rt, raw as Extract<Effect, { type: 'regionalEncounter' }>, effects => this.dispatch(effects));
    });
    this.registerHandler('startFestivalActivity', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'startFestivalActivity' }>;
      if (festivalActivityReason(rt.store.getState(), rt.reg, e)) return;
      let wasPartner = false;
      rt.store.mutate(s => { wasPartner = prepareFestivalActivity(s, e).wasPartner; });
      const f = FESTIVALS.find(f => f.id === e.festivalId)!;
      const placeKey = `festival.place.${rt.store.getState().locationId}`;
      const params = { place: rt.reg.t(placeKey), name: e.npcId ? rt.reg.npcs.get(e.npcId).name : '' };
      // 先记开始日；跨午夜后仍由同一段正文完成原日期的活动。
      this.dispatchOne({ type: 'advanceTime', minutes: e.kind === 'date' ? f.dateMinutes : 30 });
      this.dispatchOne({ type: 'emitLog', clearBefore: true, params, keys: e.kind === 'date'
        ? [`festival.${f.id}.date_open`, `festival.${f.id}.${e.npcId}`, `festival.date_end.${wasPartner ? 'partner' : 'friend'}`]
        : [`festival.${f.id}.celebrate`] });
    });
    this.registerHandler('finishFestivalActivity', (_raw, rt) => {
      let completed: ReturnType<typeof completeFestivalActivity> = null;
      rt.store.mutate(s => { completed = completeFestivalActivity(s); });
      const p = completed as ReturnType<typeof completeFestivalActivity>;
      if (!p) return;
      if (p.kind === 'date' && p.npcId) {
        this.dispatchOne({ type: 'modifyNpcAttitude', npcId: p.npcId, delta: 5, source: 'festival_date' });
      } else {
        this.dispatch([{ type: 'modifyStat', target: 'hunger', delta: 12 }, { type: 'modifyStat', target: 'thirst', delta: 8 }]);
      }
    });
    this.registerHandler('academicSession', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'academicSession' }>;
      if (academicSessionReason(rt.store.getState(), rt.reg, e.courseId, e.mode)) return;
      rt.store.mutate(s => { completeAcademicSession(s, e.courseId, e.mode); });
      this.dispatchOne({ type: 'advanceTime', minutes: e.mode === 'exam' ? 30 : 45 });
      this.dispatchOne({ type: 'emitLog', key: `academy.${e.courseId}.${e.mode}`, clearBefore: true });
      if (e.mode === 'exam' && e.courseId === 'fieldcare') this.dispatch([
        { type: 'addItem', itemId: 'bandage', count: 2 }, { type: 'addItem', itemId: 'fog_cure', count: 1 },
      ]);
    });
    this.registerHandler('beginPartnership', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'beginPartnership' }>;
      let begun = false;
      rt.store.mutate(s => { begun = beginPartnership(s, rt.reg, e.npcId); });
      if (begun) rt.appendLog('romance.established', 'safe', { name: rt.reg.npcs.get(e.npcId).name });
    });
    this.registerHandler('exposePartnership', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'exposePartnership' }>;
      if (!rt.store.getState().partnerships?.partners[e.npcId]) return;
      let involved: string[] = [];
      rt.store.mutate(s => { involved = exposePartnership(s, e.npcId); });
      rt.appendLog(involved.length ? 'romance.scandal' : 'romance.exposed', involved.length ? 'danger' : 'system',
        { name: rt.reg.npcs.get(e.npcId).name, names: involved.map(id => rt.reg.npcs.get(id).name).join('、') });
    });
    this.registerHandler('modifyStat', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'modifyStat' }>;
      const def: StatDef | undefined = rt.reg.stats.tryGet(e.target);
      const min = def?.min ?? -Infinity;
      const max = def?.max ?? Infinity;
      let variance = 0;
      if (e.variance && e.variance > 0) variance = rt.rng.int(-e.variance, e.variance);

      const stateNow = rt.store.getState();
      const growthMul = e.target === 'corruption' && (e.delta ?? 0) > 0 && !e.corruptionSettled && stateNow.phase === 'world'
        ? getCorruptionGrowthMultiplier(rt.reg, stateNow)
        : 1;
      const partyCostMul = (e.delta ?? 0) < 0
        ? e.target === 'aether'
          ? getPartyManaCostMultiplier(stateNow)
          : e.target === 'hunger' || e.target === 'thirst' || e.target === 'nutrition'
            ? getPartySurvivalCostMultiplier(stateNow)
            : 1
        : 1;
      const baseDelta = e.delta ?? 0;
      const effectiveDelta = growthMul !== 1
        ? baseDelta * growthMul
        : partyCostMul !== 1
          ? baseDelta * partyCostMul
          : baseDelta;
      const before = stateNow.stats[e.target] ?? 0;
      const value = (e.set ?? (before + effectiveDelta)) + variance;
      // 装备回魔和污染修正含小数，不能在每次短行动后取整丢失或放大加成。
      const rounded = ['aether', 'corruption', 'hp'].includes(e.target) ? roundTo(value, 8) : Math.round(value);
      rt.store.mutate((s) => {
        s.stats[e.target] = Math.max(min, Math.min(max, rounded));
      });

      const after = rt.store.getState().stats[e.target];
      const actualDelta = roundTo(after - before, 4);
      if (actualDelta !== 0) {
        rt.bus.emit('STAT_CHANGED', { stat: e.target, before, after, delta: actualDelta });
        if (e.target === 'corruption') {
          rt.bus.emit('CORRUPTION_CHANGED', { before, after, delta: actualDelta });
        }
      }
      if (e.reasonKey) {
        rt.appendLog(e.reasonKey, after - before >= 0 ? 'system' : 'warn');
      }
    });

    this.registerHandler('addItem', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'addItem' }>;
      const count = e.count ?? 1;
      let added = 0;
      let overflow: Array<{ itemId: string; count: number }> = [];
      rt.store.mutate((s) => {
        const res = addItemWithRouting(rt.reg, s, e.itemId, count);
        added = res.addedCount;
        overflow = res.overflow;
      });
      if (added > 0) {
        rt.bus.emit('ITEM_ADDED', { itemId: e.itemId, count: added });
      }
      if (added > 0 || overflow.length > 0) {
        // 自动发现联动：获得新物品时，若存在对应图鉴物品词条且尚未解锁，自动收入图鉴
        const gid = `item:${e.itemId}`;
        const gentry = rt.reg.glossary.tryGet(gid);
        if (gentry && !(rt.store.getState().codex?.entries[gid])) {
          this.dispatch([{ type: 'unlockGlossary', entryId: gid }]);
        }
      }
      if (overflow.length > 0) {
        rt.bus.emit('LOOT_OVERFLOW', { items: overflow });
      }
    });

    this.registerHandler('removeItem', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'removeItem' }>;
      const count = e.count ?? 1;
      let removed = 0;
      rt.store.mutate((s) => {
        const invCur = s.inventory[e.itemId] ?? 0;
        const takeInv = Math.min(invCur, count);
        if (takeInv > 0) {
          const left = invCur - takeInv;
          if (left <= 0) delete s.inventory[e.itemId];
          else s.inventory[e.itemId] = left;
          removed += takeInv;
        }
        let rem = count - takeInv;
        if (rem > 0 && s.questItems && (s.questItems[e.itemId] ?? 0) > 0) {
          const qCur = s.questItems[e.itemId] ?? 0;
          const takeQ = Math.min(qCur, rem);
          const qLeft = qCur - takeQ;
          if (qLeft <= 0) delete s.questItems[e.itemId];
          else s.questItems[e.itemId] = qLeft;
          removed += takeQ;
          rem -= takeQ;
        }
      });
      if (removed > 0) rt.bus.emit('ITEM_REMOVED', { itemId: e.itemId, count: removed });
    });

    this.registerHandler('addTag', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'addTag' }>;
      let added = false;
      rt.store.mutate((s) => {
        if (!s.tags.includes(e.tagId)) {
          s.tags.push(e.tagId);
          added = true;
        }
      });
      if (added) rt.bus.emit('TAG_ADDED', { tagId: e.tagId });
    });

    this.registerHandler('removeTag', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'removeTag' }>;
      let removed = false;
      rt.store.mutate((s) => {
        const idx = s.tags.indexOf(e.tagId);
        if (idx >= 0) {
          s.tags.splice(idx, 1);
          removed = true;
        }
      });
      if (removed) rt.bus.emit('TAG_REMOVED', { tagId: e.tagId });
    });

    this.registerHandler('advanceTime', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'advanceTime' }>;
      this.moveClockTo(rt.store.getState().time + e.minutes, e.exposure);
    });

    this.registerHandler('setFlag', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'setFlag' }>;
      let unlockedEntries: Array<{ npcId: string; capId: AttitudeCapId; ruleId: string }> = [];
      rt.store.mutate((s) => {
        const val =
          e.value === '__time__'
            ? s.time
            : e.value === '__day__'
              ? Math.floor(s.time / 1440) + 1
              : e.value;
        if (e.scope === 'world') s.flags[e.key] = val;
        else s.player.flags[e.key] = val;
        const ruleRes = processAttitudeUnlockRules(s);
        unlockedEntries = ruleRes.unlockedByRule.map((entry) => ({ ...entry }));
      });
      const seen = new Set<string>();
      for (const entry of unlockedEntries) {
        if (seen.has(entry.npcId)) continue;
        seen.add(entry.npcId);
        this.logAttitudeStageChange(rt, entry.npcId);
        this.checkRelationshipCodexStages(entry.npcId);
      }
    });

    this.registerHandler('incrementFlag', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'incrementFlag' }>;
      rt.store.mutate((s) => {
        const bag = e.scope === 'world' ? s.flags : s.player.flags;
        const nextVal = Number(bag[e.key] ?? 0) + e.delta;
        bag[e.key] = nextVal;
        if (e.key === AILIN_CARE_PROGRESS_FLAG && nextVal >= AILIN_CARE_TARGET) {
          s.player.flags[AILIN_READY_TO_WAKE_FLAG] = true;
        }
      });
    });

    this.registerHandler('gotoNode', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'gotoNode' }>;
      const node = rt.reg.nodes.get(e.nodeId);
      const prev = rt.store.getState().locationId;
      rt.store.mutate((s) => {
        s.locationId = e.nodeId;
        s.phase = node.phase;
        s.objectiveKey = node.world?.objectives[0] ?? null;
      });
      // 先建立新地点的阅读区，再追加抵达剧情。搜救可能再次改道，不能让旧目的地清空它。
      rt.bus.emit('NODE_ENTERED', { nodeId: e.nodeId, previousId: prev });
      if (prev !== e.nodeId && rt.store.getState().locationId === e.nodeId) rt.locationHooks?.onEnterNode?.(e.nodeId, prev);
    });

    this.registerHandler('emitLog', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'emitLog' }>;
      const style = e.style ?? 'narrative';
      if (e.clearBefore) {
        rt.bus.emit('LOG_CLEARED', {});
      }
      // 条件段落按配置顺序过滤，保证同一次剧情节拍前后的分支读取一致状态。
      if (e.conditionalKeys && e.conditionalKeys.length > 0) {
        const state = rt.store.getState();
        const keys = e.conditionalKeys
          .filter((entry) => !entry.condition || evaluateCondition(entry.condition, { state, reg: rt.reg }))
          .map((entry) => entry.key);
        keys.forEach((key, idx) => rt.appendLog(key, style, e.params, idx === 0 && !e.clearBefore));
        return;
      }
      // 支持多段 keys（多段视为同一次交互节拍，仅组首段加 beatStart 留白区隔）。
      if (e.keys && e.keys.length > 0) {
        e.keys.forEach((key, idx) => {
          rt.appendLog(key, style, e.params, idx === 0 && !e.clearBefore);
        });
        return;
      }
      if (e.key) rt.appendLog(e.key, style, e.params, !e.clearBefore);
    });

    this.registerHandler('feedback', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'feedback' }>;
      if (e.kind === 'shake') rt.bus.emit('FEEDBACK_SHAKE', {});
      else if (e.kind === 'flash') rt.bus.emit('FEEDBACK_FLASH', { tone: e.tone ?? 'danger' });
      else if (e.kind === 'pop') rt.bus.emit('FEEDBACK_POP', {});
    });

    const handleModifyNpcAttitude = (
      raw: Effect,
      rt: EffectRuntime,
    ): void => {
      const e = raw as Extract<Effect, { type: 'modifyNpcAffection' | 'modifyNpcAttitude' }>;
      const def = rt.reg.npcs.tryGet(e.npcId);
      if (!def || def.noAttitude === true) return;
      let result: AttitudeChangeResult | null = null;
      rt.store.mutate((s) => {
        if (isNpcPermanentlyRemoved(s, e.npcId)) return;
        const npc = ensureNpcRuntime(s.npcs, def);
        const cfg = getAttitudeConfig(e.npcId);
        result =
          e.set !== undefined
            ? setNpcAttitude(npc, e.set, cfg)
            : applyAttitudeDelta(npc, e.delta ?? 0, { canDemote: e.canDemote === true, source: e.source }, cfg);
      });
      if (result) {
        const res = result as AttitudeChangeResult;
        if (res.stageChanged) {
          this.logAttitudeStageChange(rt, e.npcId);
        }
        this.checkRelationshipCodexStages(e.npcId);
      }
    };
    this.registerHandler('modifyNpcAffection', handleModifyNpcAttitude);
    this.registerHandler('modifyNpcAttitude', handleModifyNpcAttitude);

    this.registerHandler('unlockNpcCap', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'unlockNpcCap' }>;
      const def = rt.reg.npcs.tryGet(e.npcId);
      if (!def || def.noAttitude === true) return;
      let result: UnlockCapResult | null = null;
      rt.store.mutate((s) => {
        if (isNpcPermanentlyRemoved(s, e.npcId)) return;
        const npc = ensureNpcRuntime(s.npcs, def);
        result = unlockNpcCapRuntime(npc, e.capId, getAttitudeConfig(e.npcId));
      });
      if (result) {
        const res = result as UnlockCapResult;
        if (res.newlyUnlocked || res.stageChanged) {
          this.logAttitudeStageChange(rt, e.npcId);
          this.checkRelationshipCodexStages(e.npcId);
        }
      }
    });

    this.registerHandler('attitudeCounter', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'attitudeCounter' }>;
      const def = rt.reg.npcs.tryGet(e.npcId);
      if (!def || def.noAttitude === true) return;
      let newlyUnlockedCaps: AttitudeCapId[] = [];
      let stageChangedNpcIds: string[] = [];
      rt.store.mutate((s) => {
        if (isNpcPermanentlyRemoved(s, e.npcId)) return;
        const npc = ensureNpcRuntime(s.npcs, def);
        const prev = getAttitudeCounter(s, npc, e.counter);
        const next = Math.max(0, prev + (e.delta ?? 1));
        setAttitudeCounter(s, npc, e.counter, next);
        const beforeStages = new Map<string, string>();
        for (const [npcId, runtime] of Object.entries(s.npcs)) {
          beforeStages.set(npcId, runtime.attitudeStage ?? runtime.relationship ?? 'friend');
        }
        const ruleRes = processAttitudeUnlockRules(s, e.npcId, getAttitudeConfig(e.npcId));
        newlyUnlockedCaps = ruleRes.newlyUnlockedCaps;
        stageChangedNpcIds = [];
        for (const [npcId, runtime] of Object.entries(s.npcs)) {
          const now = runtime.attitudeStage ?? runtime.relationship ?? 'friend';
          if (beforeStages.get(npcId) !== now) stageChangedNpcIds.push(npcId);
        }
      });
      const relevantUnlock =
        newlyUnlockedCaps.length > 0 && (!e.capId || newlyUnlockedCaps.includes(e.capId));
      if (relevantUnlock && e.unlockLogKeys && e.unlockLogKeys.length > 0) {
        const style = e.unlockLogStyle ?? 'narrative';
        e.unlockLogKeys.forEach((key, idx) => {
          rt.appendLog(key, style, undefined, idx === 0);
        });
      }
      if (relevantUnlock) {
        this.logAttitudeStageChange(rt, e.npcId);
      }
      if (stageChangedNpcIds.length > 0) {
        for (const npcId of stageChangedNpcIds) {
          this.checkRelationshipCodexStages(npcId);
        }
      }
    });

    this.registerHandler('setNpcMet', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'setNpcMet' }>;
      const def = rt.reg.npcs.tryGet(e.npcId);
      if (!def) return;
      rt.store.mutate((s) => {
        if (isNpcPermanentlyRemoved(s, e.npcId)) return;
        const npc = ensureNpcRuntime(s.npcs, def);
        npc.met = e.met ?? true;
        refreshNpcRelationship(def, npc);
      });
    });

    this.registerHandler('setNpcStatus', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'setNpcStatus' }>;
      const def = rt.reg.npcs.tryGet(e.npcId);
      if (!def) return;
      rt.store.mutate((s) => {
        if (isNpcPermanentlyRemoved(s, e.npcId)) return;
        const npc = ensureNpcRuntime(s.npcs, def);
        npc.status = e.status;
        if (e.status === 'missing' || e.status === 'dead' || e.status === 'estranged' || e.status === 'coma') npc.isCompanion = false;
        refreshNpcRelationship(def, npc);
      });
      if (e.status === 'coma') this.simHooks.onEnterComa?.(e.npcId);
    });

    this.registerHandler('setNpcCompanion', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'setNpcCompanion' }>;
      const def = rt.reg.npcs.tryGet(e.npcId);
      if (!def) return;
      rt.store.mutate((s) => {
        if (isNpcPermanentlyRemoved(s, e.npcId)) return;
        const npc = ensureNpcRuntime(s.npcs, def);
        npc.isCompanion = e.isCompanion;
        if (e.isCompanion) {
          npc.met = true;
          if (npc.status === 'coma') npc.status = 'normal';
        }
        refreshNpcRelationship(def, npc);
      });
      this.checkRelationshipCodexStages(e.npcId);
    });

    this.registerHandler('removeNpcPermanently', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'removeNpcPermanently' }>;
      const def = rt.reg.npcs.tryGet(e.npcId);
      if (!def) return;
      rt.store.mutate((s) => {
        const npc = ensureNpcRuntime(s.npcs, def);
        npc.permanentlyRemoved = true;
        npc.isCompanion = false;
        if (npc.status !== 'dead') npc.status = 'estranged';
        s.player.flags[`${e.npcId}_permanently_removed`] = true;
        transferPartyPocketToStorage(s, e.npcId, rt.reg);
        // 发布者永久离场后，其名下进行中的 NPC 委托自动失败关闭
        if (s.quests) {
          for (const [qid, prog] of Object.entries(s.quests)) {
            if (prog.status === 'active' && rt.reg.quests.tryGet(qid)?.giverNpcId === e.npcId) {
              prog.status = 'failed';
              prog.completedAt = s.time;
            }
          }
        }
      });
    });

    this.registerHandler('acceptQuest', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'acceptQuest' }>;
      if (!rt.reg.quests.tryGet(e.questId)) return;
      let accepted = false;
      rt.store.mutate((s) => {
        if (!s.quests) s.quests = {};
        if (s.quests[e.questId]) return;
        s.quests[e.questId] = { status: 'active', acceptedAt: s.time };
        accepted = true;
      });
      if (accepted) {
        // 接取任务时确保目标 HUD 模块已解锁（已解锁则幂等忽略）
        this.dispatch([{ type: 'unlockHudModules', modules: ['objective'] }]);
        rt.bus.emit('QUEST_UPDATED', { questId: e.questId, action: 'accepted' });
      }
    });

    this.registerHandler('completeQuest', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'completeQuest' }>;
      if (!rt.reg.quests.tryGet(e.questId)) return;
      let completed = false;
      rt.store.mutate((s) => {
        const cur = s.quests?.[e.questId];
        if (!cur || cur.status !== 'active') return;
        cur.status = 'completed';
        cur.completedAt = s.time;
        completed = true;
      });
      if (completed) rt.bus.emit('QUEST_UPDATED', { questId: e.questId, action: 'completed' });
    });

    this.registerHandler('failQuest', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'failQuest' }>;
      if (!rt.reg.quests.tryGet(e.questId)) return;
      let failed = false;
      rt.store.mutate((s) => {
        if (!s.quests) s.quests = {};
        const cur = s.quests[e.questId];
        if (cur && cur.status !== 'active') return;
        s.quests[e.questId] = { status: 'failed', acceptedAt: cur?.acceptedAt ?? s.time, completedAt: s.time };
        failed = true;
      });
      if (failed) rt.bus.emit('QUEST_UPDATED', { questId: e.questId, action: 'failed' });
    });

    this.registerHandler('addBuff', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'addBuff' }>;
      const def = rt.reg.buffs.tryGet(e.buffId);
      if (!def) return;
      let added = false;
      rt.store.mutate((s) => {
        s.buffs = s.buffs ?? [];
        if (s.buffs.some((b) => b.id === e.buffId)) return;
        s.buffs = [...s.buffs, { id: e.buffId, appliedAt: s.time }];
        added = true;
      });
      if (added) {
        rt.bus.emit('BUFFS_UPDATED', {});
        // 每个 Buff 自动解锁对应图鉴词条
        if (rt.reg.glossary.has(def.glossaryId) && !rt.store.getState().codex?.entries[def.glossaryId]) {
          this.dispatch([{ type: 'unlockGlossary', entryId: def.glossaryId }]);
        }
      }
    });

    this.registerHandler('equipItem', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'equipItem' }>;
      const item = rt.reg.items.tryGet(e.itemId);
      if (!item?.slot || item.category !== 'equipment') return;
      const s = rt.store.getState();
      if ((s.inventory[e.itemId] ?? 0) <= 0) return;
      const slot = item.slot;
      rt.store.mutate((st) => {
        st.equipment ??= {};
        const old = st.equipment[slot];
        const inv = st.inventory;
        inv[e.itemId] = (inv[e.itemId] ?? 0) - 1;
        if (inv[e.itemId] <= 0) delete inv[e.itemId];
        if (old) inv[old.itemId] = (inv[old.itemId] ?? 0) + 1;
        st.equipment[slot] = {
          itemId: e.itemId,
          durability: item.durability ?? item.maxDurability ?? 100,
          maxDurability: item.maxDurability ?? 100,
        };
      });
    });

    this.registerHandler('unequipItem', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'unequipItem' }>;
      rt.store.mutate((st) => {
        const cur = st.equipment?.[e.slot];
        if (!cur) return;
        delete st.equipment[e.slot];
        st.inventory[cur.itemId] = (st.inventory[cur.itemId] ?? 0) + 1;
      });
    });

    this.registerHandler('grantNoahBag', (_raw, rt) => {
      const s = rt.store.getState();
      if (ownsItemAnywhere(s, NOAH_BAG_ITEM_ID) || s.player.flags.ever_owned_noah_bag === true) return;
      rt.store.mutate((st) => {
        st.equipment ??= {};
        st.bagContents ??= {};
        if (!st.equipment.backpack) {
          st.equipment.backpack = { itemId: NOAH_BAG_ITEM_ID, durability: 100, maxDurability: 100 };
        } else {
          st.inventory[NOAH_BAG_ITEM_ID] = (st.inventory[NOAH_BAG_ITEM_ID] ?? 0) + 1;
        }
        for (const [id, n] of Object.entries(NOAH_BAG_STARTER_LOOT)) {
          st.bagContents[id] = (st.bagContents[id] ?? 0) + n;
        }
        st.player.flags.ever_owned_noah_bag = true;
      });
    });

    this.registerHandler('setEquipmentDurability', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'setEquipmentDurability' }>;
      rt.store.mutate((st) => {
        const cur = st.equipment?.[e.slot];
        if (!cur) return;
        cur.durability = Math.max(0, Math.min(cur.maxDurability, Math.round(e.durability)));
      });
    });

    this.registerHandler('sleepUntilMorning', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'sleepUntilMorning' }>;
      // 当晚选定的亮度必须在时间结算前生效，不能沿用上一晚的恢复倍率。
      rt.store.mutate(s => { s.vigilLight = e.vigilMode ?? s.vigilLight ?? 'dark'; });
      const state = rt.store.getState();
      const prev = state.time;
      const nextDayIndex = Math.floor(prev / 1440) + 1;
      const nextDayStart = nextDayIndex * 1440;
      const forcedWake = getForcedDressMorningWakeMinutes(state, rt.reg, nextDayIndex + 1);
      this.moveClockTo(nextDayStart + (forcedWake ?? DEFAULT_WAKE_MINUTES));
    });

    this.registerHandler('removeBuff', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'removeBuff' }>;
      let removed = false;
      rt.store.mutate((s) => {
        if (!s.buffs?.some((b) => b.id === e.buffId)) return;
        s.buffs = s.buffs.filter((b) => b.id !== e.buffId);
        removed = true;
      });
      if (removed) rt.bus.emit('BUFFS_UPDATED', {});
    });

    this.registerHandler('unlockAchievement', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'unlockAchievement' }>;
      const def = rt.reg.achievements.tryGet(e.id);
      if (!def) return;
      let unlocked = false;
      rt.store.mutate((s) => {
        if (!s.achievements) s.achievements = {};
        if (!s.achievements[e.id]) {
          s.achievements[e.id] = { unlockedAt: s.time };
          unlocked = true;
        }
      });
      if (unlocked) rt.bus.emit('ACHIEVEMENT_UNLOCKED', { achievementId: e.id, hidden: Boolean(def.hidden) });
    });

    this.registerHandler('unlockRecipe', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'unlockRecipe' }>;
      const recipe = CRAFT_RECIPES.find((r) => r.id === e.recipeId);
      const flag = recipe?.unlockFlag;
      if (!recipe || !flag) return;
      let unlocked = false;
      rt.store.mutate((s) => {
        if (s.player.flags[flag]) return;
        s.player.flags[flag] = true;
        unlocked = true;
      });
      if (unlocked) rt.bus.emit('RECIPE_UNLOCKED', { recipeId: recipe.id });
    });

    this.registerHandler('startTimedObjective', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'startTimedObjective' }>;
      const def = rt.reg.timedObjectives.tryGet(e.objectiveId);
      if (!def) return;
      let started = false;
      rt.store.mutate((s) => {
        if (!s.timedObjectives) s.timedObjectives = {};
        if (s.timedObjectives[e.objectiveId]) return;
        const deadlineAt = s.time + def.durationMinutes;
        s.timedObjectives[e.objectiveId] = {
          id: e.objectiveId,
          status: 'active',
          startedAt: s.time,
          deadlineAt,
          guaranteeAt: def.guaranteeLeadMinutes !== undefined ? deadlineAt - def.guaranteeLeadMinutes : undefined,
        };
        started = true;
      });
      if (started) {
        this.dispatch([{ type: 'unlockHudModules', modules: ['objective'] }]);
        rt.bus.emit('TIMED_OBJECTIVE_UPDATED', { objectiveId: e.objectiveId, action: 'accepted' });
      }
    });

    this.registerHandler('completeTimedObjective', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'completeTimedObjective' }>;
      const def = rt.reg.timedObjectives.tryGet(e.objectiveId);
      let completed = false;
      rt.store.mutate((s) => {
        const obj = s.timedObjectives?.[e.objectiveId];
        if (!obj || obj.status !== 'active') return;
        obj.status = 'completed';
        obj.completedAt = s.time;
        obj.completedBy = e.by ?? 'player';
        completed = true;
      });
      if (!completed) return;
      if (e.by === 'guarantee' && def?.guaranteeEffects?.length) this.dispatch(def.guaranteeEffects);
      rt.bus.emit('TIMED_OBJECTIVE_UPDATED', { objectiveId: e.objectiveId, action: 'completed' });
      if (def?.completeEffects?.length) this.dispatch(def.completeEffects);
    });

    this.registerHandler('autoEquipItem', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'autoEquipItem' }>;
      const item = rt.reg.items.tryGet(e.itemId);
      if (!item?.slot || item.category !== 'equipment') return;
      const slot = item.slot;
      const before = rt.store.getState();
      const old = before.equipment?.[slot];
      if (old?.itemId === e.itemId) return;
      const newInInventory = (before.inventory[e.itemId] ?? 0) > 0;
      const freeAfterRemove = mainPackFreeSlots(before) + (newInInventory ? 1 : 0);
      rt.store.mutate((st) => {
        st.equipment ??= {};
        const cur = st.equipment[slot];
        if (cur && cur.itemId !== e.itemId) {
          if (freeAfterRemove >= 1) {
            st.inventory[cur.itemId] = (st.inventory[cur.itemId] ?? 0) + 1;
          } else {
            const slots = getEffectiveStorageSlots(st);
            const maxStack = rt.reg.items.tryGet(cur.itemId)?.maxStack ?? 999;
            const existing = slots.findIndex((s) => s && s.itemId === cur.itemId && s.count < maxStack);
            const target = existing >= 0 ? existing : slots.findIndex((s) => !s);
            if (target >= 0) {
              if (existing >= 0) slots[target]!.count += 1;
              else slots[target] = { itemId: cur.itemId, count: 1 };
              st.storageSlots = slots;
              st.storage = aggregateStacks(slots);
              st.storagePositions = storagePositionsFromSlots(slots);
            } else {
              st.inventory[cur.itemId] = (st.inventory[cur.itemId] ?? 0) + 1;
            }
          }
        }
        const invCount = st.inventory[e.itemId] ?? 0;
        if (invCount > 0) {
          if (invCount <= 1) delete st.inventory[e.itemId];
          else st.inventory[e.itemId] = invCount - 1;
        }
        st.equipment[slot] = {
          itemId: e.itemId,
          durability: item.durability ?? item.maxDurability ?? 100,
          maxDurability: item.maxDurability ?? 100,
        };
      });
    });

    this.registerHandler('removeItemEverywhere', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'removeItemEverywhere' }>;
      rt.store.mutate((st) => {
        delete st.inventory[e.itemId];
        delete st.bagContents[e.itemId];
        delete st.storage[e.itemId];
        if (st.questItems) delete st.questItems[e.itemId];
        if (st.pendingLoot) st.pendingLoot = st.pendingLoot.filter((s) => s.itemId !== e.itemId);
        if (st.inventoryStacks) st.inventoryStacks = st.inventoryStacks.filter((s) => s.itemId !== e.itemId);
        if (st.bagStacks) st.bagStacks = st.bagStacks.filter((s) => s.itemId !== e.itemId);
        if (st.storageSlots) st.storageSlots = st.storageSlots.map((s) => (s?.itemId === e.itemId ? null : s));
        if (st.storagePositions) delete st.storagePositions[e.itemId];
        if (st.partyPockets) {
          for (const [npcId, stacks] of Object.entries(st.partyPockets)) {
            const kept = stacks.filter((s) => s.itemId !== e.itemId);
            if (kept.length > 0) st.partyPockets[npcId] = kept;
            else delete st.partyPockets[npcId];
          }
        }
        for (const slot of Object.keys(st.equipment ?? {}) as EquipSlot[]) {
          if (st.equipment?.[slot]?.itemId === e.itemId) delete st.equipment[slot];
        }
      });
    });

    this.registerHandler('setPlayerName', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'setPlayerName' }>;
      const name = normalizePlayerName(e.name ?? DEFAULT_PLAYER_NAME);
      rt.store.mutate((s) => {
        s.player.name = name;
      });
    });

    this.registerHandler('unlockHudModules', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'unlockHudModules' }>;
      const newlyUnlocked: typeof e.modules = [];
      rt.store.mutate((s) => {
        for (const m of e.modules) {
          if (!s.unlockedHud[m]) {
            s.unlockedHud[m] = true;
            newlyUnlocked.push(m);
          }
        }
      });
      if (newlyUnlocked.length > 0) {
        rt.bus.emit('HUD_MODULES_UNLOCKED', { modules: newlyUnlocked });
      }
    });

    this.registerHandler('setObjective', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'setObjective' }>;
      rt.store.mutate((s) => {
        s.objectiveKey = e.textKey;
      });
    });

    this.registerHandler('setTime', (raw) => {
      const e = raw as Extract<Effect, { type: 'setTime' }>;
      this.moveClockTo(e.minutes);
    });

    this.registerHandler('unlockGlossary', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'unlockGlossary' }>;
      const def = rt.reg.glossary.tryGet(e.entryId);
      if (!def) return;
      let isNew = false;
      rt.store.mutate((s) => {
        if (!s.codex) s.codex = { entries: {} };
        if (!s.codex.entries[e.entryId]) {
          s.codex.entries[e.entryId] = {
            unlockedAt: s.time,
            unlockedStages: [],
            unread: true,
          };
          isNew = true;
        }
      });
      if (isNew) rt.bus.emit('CODEX_UPDATED', { entryId: e.entryId, isNew: true });
    });

    this.registerHandler('unlockGlossaryStage', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'unlockGlossaryStage' }>;
      const def = rt.reg.glossary.tryGet(e.entryId);
      if (!def) return;
      const stageExists = (def.stages ?? []).some((st) => st.id === e.stageId);
      if (!stageExists) return;

      let emit: { entryId: string; isNew: boolean; stageId?: string } | null = null;
      rt.store.mutate((s) => {
        if (!s.codex) s.codex = { entries: {} };
        const existing = s.codex.entries[e.entryId];
        if (!existing) {
          // 词条未解锁时先自动解锁再追加该阶段；首次出现归为「新词条」
          s.codex.entries[e.entryId] = {
            unlockedAt: s.time,
            unlockedStages: [e.stageId],
            unread: true,
          };
          emit = { entryId: e.entryId, isNew: true };
        } else if (!existing.unlockedStages.includes(e.stageId)) {
          existing.unlockedStages.push(e.stageId);
          existing.unread = true;
          emit = { entryId: e.entryId, isNew: false, stageId: e.stageId };
        }
      });
      if (emit) rt.bus.emit('CODEX_UPDATED', emit);
    });

    this.registerHandler('useItem', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'useItem' }>;
      const item = rt.reg.items.tryGet(e.itemId);
      if (!item || !item.useEffects || item.useEffects.length === 0) return;
      if (this.activeItemUses.has(e.itemId)) return;
      const cur = rt.store.getState().inventory[e.itemId] ?? 0;
      if (cur <= 0) return;

      const times = Math.min(cur, e.count ?? 1);
      this.activeItemUses.add(e.itemId);
      try {
        for (let i = 0; i < times; i++) {
          if ((rt.store.getState().inventory[e.itemId] ?? 0) <= 0) break;
          this.dispatch(item.useEffects);
        }
      } finally {
        this.activeItemUses.delete(e.itemId);
      }
      this.simHooks.afterItemUsed?.();
    });

    this.registerHandler('modifyLampFuel', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'modifyLampFuel' }>;
      if (this.simHooks.modifyLampFuel) this.simHooks.modifyLampFuel(e.hours);
      else {
        rt.store.mutate((s) => { s.dormLampFuelHours = Math.max(0, s.dormLampFuelHours + e.hours); });
      }
    });

    this.registerHandler('modifyNoahCorruption', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'modifyNoahCorruption' }>;
      if (this.simHooks.modifyNoahCorruption) {
        if (e.set !== undefined) {
          const cur = rt.store.getState().noahCorruption ?? 0;
          this.simHooks.modifyNoahCorruption(e.set - cur);
        } else {
          this.simHooks.modifyNoahCorruption(e.delta ?? 0);
        }
      } else {
        rt.store.mutate((s) => {
          s.noahCorruption = e.set !== undefined
            ? Math.max(0, Math.min(100, e.set))
            : Math.max(0, Math.min(100, (s.noahCorruption ?? 0) + (e.delta ?? 0)));
        });
      }
    });

    this.registerHandler('learnSpell', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'learnSpell' }>;
      rt.store.mutate((s) => {
        if (!s.learnedSpells) s.learnedSpells = [];
        if (!s.learnedSpells.includes(e.spellId)) s.learnedSpells.push(e.spellId);
        const id = canonicalSpellId(e.spellId);
        (s.spellMastery ??= {})[id] ??= id === 'micro_bolt' ? 60 : 0;
      });
    });

    this.registerHandler('practiceSpell', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'practiceSpell' }>;
      rt.store.mutate(s => practiceSpell(s, e.spellId));
    });

    this.registerHandler('updateRegionIntel', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'updateRegionIntel' }>;
      rt.store.mutate((s) => {
        if (!s.regionIntel) s.regionIntel = {};
        const cur = s.regionIntel[e.regionId] ?? { intelLevel: 'unknown', exploration: 0 };
        const rank = { unknown: 0, rumored: 1, visited: 2 };
        const nextLevel = e.intelLevel && rank[e.intelLevel] >= rank[cur.intelLevel] ? e.intelLevel : cur.intelLevel;
        s.regionIntel[e.regionId] = {
          intelLevel: nextLevel,
          exploration: e.exploration !== undefined ? e.exploration : cur.exploration,
          rumoredFog: e.rumoredFog ?? cur.rumoredFog,
          noteKey: e.noteKey ?? cur.noteKey,
        };
      });
      rt.bus.emit('REGION_INTEL_UPDATED', { regionId: e.regionId });
    });

    this.registerHandler('startCombat', (raw) => {
      const e = raw as Extract<Effect, { type: 'startCombat' }>;
      this.simHooks.startCombat?.(e.enemyId, e.initialDamage);
    });

    this.registerHandler('blackout', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'blackout' }>;
      rt.bus.emit('CINEMATIC_BLACKOUT', { duration: e.duration ?? 2400 });
    });

    this.registerHandler('showCg', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'showCg' }>;
      rt.bus.emit('CG_REQUESTED', { cgId: e.cgId });
    });

    this.registerHandler('peekMap', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'peekMap' }>;
      rt.bus.emit('MAP_PEEK_REQUESTED', {
        nodeId: e.nodeId,
        duration: e.duration,
        returnAfter: e.returnAfter,
      });
    });

    this.registerHandler('clearMapPeek', (_raw, rt) => {
      rt.bus.emit('MAP_PEEK_CLEARED', {});
    });
  }

  /** 睡眠、赶路和直接设定时刻统一在保底点分段结算，换装后的加成只影响余下时间。 */
  private moveClockTo(target: number, exposure?: import('./types').TimeExposureContext): void {
    const { store, bus, reg } = this.runtime;
    const start = store.getState().time;
    const stops = new Map<number, string[]>([[target, []]]);
    if (target > start) {
      for (const obj of Object.values(store.getState().timedObjectives ?? {})) {
        if (obj.status !== 'active' || obj.guaranteeAt === undefined || obj.guaranteeAt > target) continue;
        if (!reg.timedObjectives.has(obj.id)) continue;
        const at = Math.max(start, obj.guaranteeAt);
        const ids = stops.get(at) ?? [];
        ids.push(obj.id);
        stops.set(at, ids);
      }
    }

    for (const [at, ids] of [...stops].sort(([a], [b]) => a - b)) {
      const prev = store.getState().time;
      store.mutate((s) => { s.time = at; });
      // 裂纹提灯等按行动触发的被动不因时间分段重复扣费。
      if (at === target) bus.emit('TIME_ADVANCED', { delta: target - start, total: target });
      if (at > prev) {
        this.triggerDayAdvanceIfNeeded(prev, at);
        this.simHooks.afterTimeElapsed?.(at - prev, at === target, exposure);
      }
      for (const objectiveId of ids) {
        this.dispatchOne({ type: 'completeTimedObjective', objectiveId, by: 'guarantee' });
      }
    }
  }

  private triggerDayAdvanceIfNeeded(prevTime: number, nextTime: number): void {
    if (!(nextTime > prevTime)) return;
    const prevDay = Math.floor(prevTime / 1440);
    const nextDay = Math.floor(nextTime / 1440);
    if (nextDay > prevDay) this.simHooks.onDayAdvance?.(nextDay - prevDay);
  }

  private logAttitudeStageChange(rt: EffectRuntime, npcId: string): void {
    const def = rt.reg.npcs.tryGet(npcId);
    if (!def) return;
    rt.appendLog('attitude.stage_change', 'system', { name: def.name });
  }

  /** 词条阶段兼容等级：朋友细分为 陌生(0)/熟识(1)/朋友(2)，朋友之上(3)，喜欢/爱慕(4) */
  private codexRelationshipRank(npc: GameState['npcs'][string]): number {
    const v = Math.floor(typeof npc.attitude === 'number' ? npc.attitude : npc.affection ?? 0);
    const stage = npc.attitudeStage ?? npc.relationship;
    if (stage === 'like' || stage === 'adore') return 4;
    if (stage === 'above_friend') return 3;
    if (v >= 40) return 2;
    if (v >= 20) return 1;
    if (stage === 'friend') return 0;
    return RELATIONSHIP_RANK[stage] ?? 0;
  }

  /** 当指定 NPC 的态度/关系阶段达到词条阶段 unlockWhenRelationship 阈值时，自动解锁对应图鉴追加段落（已解锁自动忽略） */
  checkRelationshipCodexStages(npcId: string): void {
    const rt = this.runtime;
    const npc = rt.store.getState().npcs[npcId];
    if (!npc) return;
    const rank = this.codexRelationshipRank(npc);

    const toUnlock: Array<{ type: 'unlockGlossaryStage'; entryId: string; stageId: string }> = [];
    for (const entry of rt.reg.glossary.all()) {
      if (entry.linkedNpcId !== npcId || !entry.stages) continue;
      for (const stage of entry.stages) {
        if (!stage.unlockWhenRelationship) continue;
        const threshold = RELATIONSHIP_RANK[stage.unlockWhenRelationship] ?? 0;
        if (rank >= threshold) {
          toUnlock.push({ type: 'unlockGlossaryStage', entryId: entry.id, stageId: stage.id });
        }
      }
    }
    if (toUnlock.length > 0) this.dispatch(toUnlock);
  }
}

export type { GameState };
