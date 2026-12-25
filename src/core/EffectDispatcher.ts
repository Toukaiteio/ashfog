import type { Effect, GameState, LogEntry, LogStyle, StatDef } from './types';
import type { ContentRegistry } from './Registry';
import type { EventBus } from './EventBus';
import type { StateStore } from './StateStore';
import { RNG } from './RNG';
import { DEFAULT_PLAYER_NAME, normalizePlayerName } from './defaults';
import { clampNpcAffection, ensureNpcRuntime, isNpcPermanentlyRemoved, refreshNpcRelationship } from './npc/state';

export const MAX_LOG_ENTRIES = 300;

const RELATIONSHIP_RANK: Record<string, number> = {
  disliked: -1,
  stranger: 0,
  acquaintance: 1,
  friend: 2,
  close: 3,
  partner: 4,
};


export type EffectHandler = (effect: Effect, runtime: EffectRuntime) => void;

export interface EffectRuntime {
  store: StateStore;
  bus: EventBus;
  reg: ContentRegistry;
  rng: RNG;
  appendLog(key: string, style: LogStyle, params?: Record<string, string | number>, beatStart?: boolean): LogEntry;
}

/**
 * 效果执行器：纯数据驱动。
 * 每个 effect.type 对应一个处理器，支持外部通过 registerHandler 扩展新的效果类型，
 * 无需修改 switch 分支或 UI。
 */
export class EffectDispatcher {
  private handlers = new Map<string, EffectHandler>();
  /** 防止 useItem 效果递归触发自身 */
  private readonly activeItemUses = new Set<string>();

  constructor(private readonly runtime: Omit<EffectRuntime, 'appendLog'> & { appendLog: EffectRuntime['appendLog'] }) {
    this.registerBuiltins();
  }

  registerHandler(type: string, handler: EffectHandler): void {
    this.handlers.set(type, handler);
  }

  dispatch(effects: readonly Effect[]): void {
    for (const effect of effects) {
      const handler = this.handlers.get(effect.type);
      if (!handler) throw new Error(`[EffectDispatcher] 未注册的效果类型: ${(effect as Effect).type}`);
      handler(effect, this.runtime as EffectRuntime);
    }
  }

  dispatchOne(effect: Effect): void {
    this.dispatch([effect]);
  }

  private registerBuiltins(): void {
    this.registerHandler('modifyStat', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'modifyStat' }>;
      const def: StatDef | undefined = rt.reg.stats.tryGet(e.target);
      const min = def?.min ?? -Infinity;
      const max = def?.max ?? Infinity;
      let variance = 0;
      if (e.variance && e.variance > 0) variance = rt.rng.int(-e.variance, e.variance);

      rt.store.mutate((s) => {
        if (e.set !== undefined) {
          s.stats[e.target] = e.set;
        } else {
          s.stats[e.target] = (s.stats[e.target] ?? 0) + (e.delta ?? 0);
        }
        s.stats[e.target] = Math.max(min, Math.min(max, Math.round(s.stats[e.target] + variance)));
      });

      const after = rt.store.getState().stats[e.target];
      const before = e.set !== undefined ? e.set : after - (e.delta ?? 0) - variance;
      const actualDelta = after - before;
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
      const maxStack = rt.reg.items.tryGet(e.itemId)?.maxStack ?? 999;
      let added = 0;
      rt.store.mutate((s) => {
        const cur = s.inventory[e.itemId] ?? 0;
        const next = Math.min(maxStack, cur + count);
        added = next - cur;
        s.inventory[e.itemId] = next;
      });
      if (added > 0) {
        rt.bus.emit('ITEM_ADDED', { itemId: e.itemId, count: added });
        // 自动发现联动：获得新物品时，若存在对应图鉴物品词条且尚未解锁，自动收入图鉴
        const gid = `item:${e.itemId}`;
        const gentry = rt.reg.glossary.tryGet(gid);
        if (gentry && !(rt.store.getState().codex?.entries[gid])) {
          this.dispatch([{ type: 'unlockGlossary', entryId: gid }]);
        }
      }
    });

    this.registerHandler('removeItem', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'removeItem' }>;
      const count = e.count ?? 1;
      let removed = 0;
      rt.store.mutate((s) => {
        const cur = s.inventory[e.itemId] ?? 0;
        removed = Math.min(cur, count);
        const left = cur - removed;
        if (left <= 0) delete s.inventory[e.itemId];
        else s.inventory[e.itemId] = left;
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
      rt.store.mutate((s) => {
        s.time += e.minutes;
      });
      rt.bus.emit('TIME_ADVANCED', { delta: e.minutes, total: rt.store.getState().time });
    });

    this.registerHandler('setFlag', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'setFlag' }>;
      rt.store.mutate((s) => {
        if (e.scope === 'world') s.flags[e.key] = e.value;
        else s.player.flags[e.key] = e.value;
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
      rt.bus.emit('NODE_ENTERED', { nodeId: e.nodeId, previousId: prev });
    });

    this.registerHandler('emitLog', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'emitLog' }>;
      const style = e.style ?? 'narrative';
      // 支持单段 key 与多段 keys（多段视为同一次交互节拍，仅组首段加 beatStart 留白区隔）
      if (e.keys && e.keys.length > 0) {
        e.keys.forEach((key, idx) => {
          rt.appendLog(key, style, e.params, idx === 0);
        });
        return;
      }
      if (e.key) rt.appendLog(e.key, style, e.params, true);
    });

    this.registerHandler('feedback', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'feedback' }>;
      if (e.kind === 'shake') rt.bus.emit('FEEDBACK_SHAKE', {});
      else if (e.kind === 'flash') rt.bus.emit('FEEDBACK_FLASH', { tone: e.tone ?? 'danger' });
      else if (e.kind === 'pop') rt.bus.emit('FEEDBACK_POP', {});
    });

    this.registerHandler('modifyNpcAffection', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'modifyNpcAffection' }>;
      const def = rt.reg.npcs.tryGet(e.npcId);
      if (!def) return;
      rt.store.mutate((s) => {
        if (isNpcPermanentlyRemoved(s, e.npcId)) return;
        const npc = ensureNpcRuntime(s.npcs, def);
        npc.affection = clampNpcAffection(
          e.set !== undefined ? e.set : npc.affection + (e.delta ?? 0),
        );
        refreshNpcRelationship(def, npc);
      });
      this.checkRelationshipCodexStages(e.npcId);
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
        if (e.status === 'missing' || e.status === 'dead' || e.status === 'estranged') npc.isCompanion = false;
        refreshNpcRelationship(def, npc);
      });
    });

    this.registerHandler('setNpcCompanion', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'setNpcCompanion' }>;
      const def = rt.reg.npcs.tryGet(e.npcId);
      if (!def) return;
      rt.store.mutate((s) => {
        if (isNpcPermanentlyRemoved(s, e.npcId)) return;
        const npc = ensureNpcRuntime(s.npcs, def);
        npc.isCompanion = e.isCompanion;
        if (e.isCompanion) npc.met = true;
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
      });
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

    this.registerHandler('setTime', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'setTime' }>;
      const prev = rt.store.getState().time;
      rt.store.mutate((s) => {
        s.time = e.minutes;
      });
      rt.bus.emit('TIME_ADVANCED', { delta: e.minutes - prev, total: e.minutes });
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
    });

    this.registerHandler('blackout', (raw, rt) => {
      const e = raw as Extract<Effect, { type: 'blackout' }>;
      rt.bus.emit('CINEMATIC_BLACKOUT', { duration: e.duration ?? 600 });
    });
  }

  /** 当指定 NPC 的关系阶段达到词条阶段 unlockWhenRelationship 阈值时，自动解锁对应图鉴追加段落（已解锁自动忽略） */
  private checkRelationshipCodexStages(npcId: string): void {
    const rt = this.runtime;
    const npc = rt.store.getState().npcs[npcId];
    if (!npc) return;
    const rank = RELATIONSHIP_RANK[npc.relationship] ?? 0;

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
