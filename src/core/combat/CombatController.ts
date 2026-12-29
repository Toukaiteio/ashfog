import type { CombatActionType, CombatIntent, CombatState } from './index';
import type { CombatPresentationAction } from './presentation';
import { CombatPresentationRecorder } from './presentation';
import {
  COMBAT_SPELLS,
  COAT_ABSORB_DURABILITY_COST,
  COAT_ABSORB_RATIO,
  COAT_BROKEN_THRESHOLD,
  FOG_COUNTER_MAX_DEFAULT,
  FOG_COUNTER_MAX_NIGHT,
  NOAH_PASSIVE_HP_RATIO,
  NOAH_PASSIVE_STAGES,
  NOAH_SUPPORT_COOLDOWN,
  STAGGER_DAMAGE_BONUS,
} from './index';
import type { Effect, GameState } from '../types';
import type { ContentRegistry } from '../Registry';
import type { StateStore } from '../StateStore';
import type { EventBus } from '../EventBus';
import type { EffectDispatcher } from '../EffectDispatcher';
import type { RNG } from '../RNG';
import { roundTo } from '../numeric';
import { applyColdDamage } from '../climate';
import { getTideInfo, isOutdoorNode } from '../exploration/tide';
import { ARCHETYPE_SPELLS } from '../systems/config';
import { effectiveSpellMpCost } from '../systems/deckEngineV2';
import { analysisLevel } from '../systems/npcEco';

/** 战斗事件（供 UI 渲染受击微震 / 跳字 / 音效） */
export interface CombatFeedback {
  /** 受击区域：enemy / player */
  shake?: 'enemy' | 'player';
  /** 跳字文本（如 -14、击退、破防失衡、驱雾） */
  float?: string;
  /** 命中音效提示 */
  sound?: 'combat_hit' | 'magic_cast' | 'toast_unlock';
}

/**
 * 回合制战斗控制器（五大机制版，纯 TS 无 UI 依赖）：
 * - 敌方意图预告：每回合公开 攻击/蓄力/逼近 意图，蓄力可被微光冲击打断
 * - 两档距离博弈：far 拉开（近战敌人必须先逼近；玩家可安全施法） / close 贴身（施法遭 50% 反击；包铁短杖平A附带击退）
 * - 破绽失衡：克制法术 / 攻击意图下成功格挡 削减破绽；归零失衡 1 回合（伤害+30%、100% 无损撤退），回合末恢复满破绽
 * - 灰雾压迫：每满 fogCounterMax 回合环境雾蚀（时段倍率 × 外套吸收）；微光冲击命中重置计数
 * - 诺亚同行援护：冷却 3 回合的 魔力分流/牵制干扰；态度朋友之上以上被动减伤；掩护撤离计入 noahCoopSurviveCount
 */
export class CombatController {
  private nextPresentationId = 1;
  private presentation: CombatPresentationRecorder | null = null;

  constructor(
    private readonly store: StateStore,
    private readonly bus: EventBus,
    private readonly reg: ContentRegistry,
    private readonly effects: EffectDispatcher,
    private readonly rng: RNG,
  ) {}

  /** 包裹同步命令，READY 必须在 COMBAT_ENDED 的同步奖励/卡堆回调全部返回后发布。 */
  private withPresentation(action: CombatPresentationAction, run: (roundLog: string[]) => boolean): boolean {
    const id = this.nextPresentationId++;
    const c = this.store.getState().combat;
    const roundLog: string[] = [];
    const previous = this.presentation;
    const presentation = c
      ? new CombatPresentationRecorder(id, action, c, () => this.store.getState(), roundLog)
      : null;
    this.presentation = presentation;
    let accepted = false;
    try {
      if (presentation) {
        presentation.beginStep('player');
        this.bus.emit('COMBAT_PRESENTATION_STARTED', {
          id,
          action: { ...presentation.sequence.action },
          before: structuredClone(presentation.sequence.before),
        });
      }
      accepted = run(roundLog);
      return accepted;
    } finally {
      this.presentation = previous;
      if (accepted && presentation) {
        presentation.finishStep();
        if (presentation.sequence.steps.length) {
          this.bus.emit('COMBAT_PRESENTATION_READY', presentation.sequence);
        } else {
          this.bus.emit('COMBAT_PRESENTATION_CANCELLED', { id });
        }
      } else {
        // 没有战斗时无法提供 START 快照，但无效命令仍以 CANCEL 收束，且不产生步骤。
        this.bus.emit('COMBAT_PRESENTATION_CANCELLED', { id });
      }
    }
  }

  private emitFeedback(feedback: CombatFeedback): void {
    this.presentation?.feedback(feedback);
    this.bus.emit('COMBAT_FEEDBACK', feedback);
  }

  /** 敌方是否近战（目前仅 雾蚀流浪犬 一类近战敌人；远程敌人无需逼近） */
  private isMeleeEnemy(c: CombatState): boolean {
    return c.fogCreature;
  }

  /** 诺亚是否同行（已苏醒、存活且同行状态） */
  private noahCompanion(): boolean {
    const s = this.store.getState();
    const noah = s.npcs.noah;
    return Boolean(noah?.met && noah.isCompanion && noah.status === 'normal' && !noah.permanentlyRemoved);
  }

  /** 诺亚态度阶段是否达到 朋友之上 及更高（单向态度，绝无双向措辞） */
  private noahAttitudeHigh(): boolean {
    const noah = this.store.getState().npcs.noah;
    if (!noah) return false;
    return NOAH_PASSIVE_STAGES.includes(noah.attitudeStage);
  }

  /** 外套先吸收，时段与装备修正由 EffectDispatcher 统一结算，战报只记录实际净增。 */
  private takeCorruption(raw: number, roundLog: string[], source: 'hit' | 'fog'): void {
    if (raw <= 0) return;
    const s = this.store.getState();
    const before = s.stats.corruption ?? 0;
    const coat = s.equipment?.outerwear;
    const intact = coat && coat.durability > COAT_BROKEN_THRESHOLD;
    // 护幕减免后可能不足 1 点，向上取整的吸收量不能倒扣已有污染。
    const taken = intact ? Math.max(0, raw - Math.ceil(raw * COAT_ABSORB_RATIO)) : raw;
    const effects: Effect[] = [];
    if (taken > 0) effects.push({ type: 'modifyStat', target: 'corruption', delta: taken });
    if (intact) {
      effects.push({ type: 'setEquipmentDurability', slot: 'outerwear', durability: coat.durability - COAT_ABSORB_DURABILITY_COST });
    }
    this.effects.dispatch(effects);
    const value = roundTo((this.store.getState().stats.corruption ?? 0) - before, 4);
    if (value > 0) {
      const key = source === 'hit' ? 'explore.combat.log_corruption' : 'explore.combat.log_fog_press';
      roundLog.push(this.format(key, { value }));
    }
  }

  private withTideBonus(c: CombatState, baseDamage: number): number {
    return isOutdoorNode(c.originNodeId) ? baseDamage + getTideInfo(this.store.getState().time).enemyAtkBonus : baseDamage;
  }

  private analysisMul(enemyId: string): number {
    return analysisLevel(this.store.getState().enemyAnalysis[enemyId]) >= 3 ? 1.12 : 1.0;
  }

  start(enemyId: string, initialDamage = 0, opts?: { distance?: 'far' | 'close'; poisePenalty?: number }): void {
    const s = this.store.getState();
    if (s.combat) return; // 战斗中不可重复开启
    const def = this.reg.enemies.tryGet(enemyId);
    if (!def) return;

    const hp = Math.max(1, def.maxHp - initialDamage);
    const log: string[] = [];
    if (initialDamage > 0) {
      log.push(this.format('explore.combat.log_preempt', { damage: def.maxHp - hp }));
    }
    log.push(this.format('explore.combat.log_start', { name: this.reg.t(def.nameKey) }));

    const outdoorNight = isOutdoorNode(s.locationId) && getTideInfo(s.time).phase === 'night';
    const maxPoise = def.fogCreature ? 2 : 3;
    const combat: CombatState = {
      enemyId: def.id,
      nameKey: def.nameKey,
      hp,
      maxHp: def.maxHp,
      minAtk: def.minAtk,
      maxAtk: def.maxAtk,
      corruptionOnHit: def.corruptionOnHit ?? 0,
      fogCreature: Boolean(def.fogCreature),
      traitKeys: def.traitKeys,
      lootItemId: def.lootItemId,
      lootCount: def.lootCount ?? 1,
      defending: false,
      round: 1,
      originNodeId: s.locationId,
      log,
      distance: opts?.distance ?? 'far',
      poise: Math.max(1, maxPoise - (opts?.poisePenalty ?? 0)),
      maxPoise,
      chargeProgress: 0,
      staggered: false,
      staggerConsumed: false,
      fogCounter: 0,
      fogCounterMax: outdoorNight ? FOG_COUNTER_MAX_NIGHT : FOG_COUNTER_MAX_DEFAULT,
      noahSupportCooldown: this.noahCompanion() ? 0 : -1,
      noahPassiveUsed: false,
      noahCovered: false,
      noahSupported: false,
      lastActionWasRiskyCast: false,
      intent: null,
    };
    combat.intent = this.rollIntent(combat);
    this.store.mutate((st) => {
      st.combat = combat;
    });
    try {
      const entry = this.store.getState().enemyAnalysis[enemyId] ?? { enemyId, encounters: 0, defeats: 0, clueCount: 0 };
      entry.encounters += 1;
      this.store.mutate((st) => { st.enemyAnalysis[enemyId] = entry; });
    } catch { /* 容错：analysis 记录不影响战斗 */ }
    this.bus.emit('COMBAT_STARTED', { enemyId });
    this.bus.emit('COMBAT_TURN', { round: 1, log: [...log] });
  }

  /** 光耀护幕回合：撑盾结算敌方行动并推进回合计数 */
  private applySpellGuardTurn(c: CombatState, roundLog: string[]): void {
    this.presentation?.beginStep('enemy');
    this.enemyTurn(c, roundLog, { defending: false, guardParried: false, riskyCast: false });
    this.presentation?.beginStep('roundEnd');
    c.wardActive = false;
    const after = this.store.getState();
    if ((after.stats.hp ?? 0) <= 0) {
      roundLog.push(this.format('explore.combat.log_defeat'));
      c.log = [...c.log, ...roundLog].slice(-30);
      this.store.mutate((st) => { st.combat = null; st.stats.hp = 1; });
      this.bus.emit('COMBAT_TURN', { round: c.round, log: roundLog });
      this.presentation?.setResult('defeat');
      this.bus.emit('COMBAT_ENDED', { result: 'defeat' });
      return;
    }
    c.round += 1;
    if (c.noahSupportCooldown > 0) c.noahSupportCooldown -= 1;
    this.tickFog(c, roundLog);
    c.intent = this.rollIntent(c);
    c.lastActionWasRiskyCast = false;
    this.commit(c, roundLog);
    this.bus.emit('COMBAT_TURN', { round: c.round, log: roundLog });
  }

  /** 敌方意图决策（回合开始前公开）：失衡时意图被取消；拉开状态近战优先逼近；血量过半或持续贴身时倾向蓄力重击 */
  private rollIntent(c: CombatState): CombatIntent {
    if (c.staggered) {
      return { kind: 'staggered', label: this.format('explore.combat.intent_staggered') };
    }
    const melee = this.isMeleeEnemy(c);
    // 近战处于拉开状态：必须先逼近
    if (melee && c.distance === 'far') {
      return { kind: 'approach', label: this.format('explore.combat.intent_approach') };
    }
    const roll = this.rng.next();
    // 蓄力重击只翻倍基础伤害，室外夜间加成与普通攻击一样只计一次。
    if (c.round >= 2 && roll < 0.3) {
      return {
        kind: 'charge',
        label: this.format('explore.combat.intent_charge'),
        damage: this.withTideBonus(c, Math.round(c.maxAtk * 2)),
        corruption: c.corruptionOnHit * 2,
        chargeTurns: 1,
      };
    }
    return {
      kind: 'attack',
      label: this.format('explore.combat.intent_attack'),
      damage: this.withTideBonus(c, c.maxAtk),
      corruption: c.corruptionOnHit,
    };
  }

  /** 诺亚援护：魔力分流（魔力 +10）/ 牵制干扰（破绽 -1）；不消耗主角行动 */
  noahSupport(kind: 'mana' | 'distract'): boolean {
    return this.withPresentation({ kind: 'support', supportKind: kind }, () => this.applyNoahSupport(kind));
  }

  private applyNoahSupport(kind: 'mana' | 'distract'): boolean {
    const c = this.store.getState().combat;
    if (!c || c.hp <= 0) return false;
    if (!this.noahCompanion() || c.noahSupportCooldown > 0) return false;

    if (kind === 'mana') {
      this.effects.dispatch([{ type: 'modifyStat', target: 'aether', delta: 10 }]);
      this.pushLog(c, this.format('explore.combat.log_noah_mana'));
    } else {
      this.reducePoise(c, 1, this.format('explore.combat.log_noah_distract'));
    }
    c.noahSupported = true;
    c.noahSupportCooldown = NOAH_SUPPORT_COOLDOWN;
    this.commit(c, []);
    this.emitFeedback({ sound: 'toast_unlock' });
    return true;
  }

  /** 掩护诺亚：挡在身前承受减伤后的本次攻击并避免诺亚受污染 */
  coverNoah(): boolean {
    return this.withPresentation({ kind: 'cover' }, (roundLog) => this.applyCoverNoah(roundLog));
  }

  private applyCoverNoah(roundLog: string[]): boolean {
    const s = this.store.getState();
    const c = s.combat;
    if (!c || c.hp <= 0) return false;
    if (!this.noahCompanion()) return false;
    const intent = c.intent;
    if (!intent || (intent.kind !== 'attack' && intent.kind !== 'charge') || intent.damage === undefined) return false;
    // 减伤 30% 的正面承受（由本回合敌人行动结算时生效）
    c.defending = true;
    c.noahCovered = true;
    roundLog.push(this.format('explore.combat.log_cover_noah'));
    this.commit(c, roundLog);
    return true;
  }

  performAction(action: CombatActionType, opts?: { spellId?: string; itemId?: string }): boolean {
    const presentationAction: CombatPresentationAction = { kind: action };
    if (opts?.spellId !== undefined) presentationAction.spellId = opts.spellId;
    if (opts?.itemId !== undefined) presentationAction.itemId = opts.itemId;
    return this.withPresentation(presentationAction, (roundLog) => this.applyAction(action, opts, roundLog));
  }

  private applyAction(action: CombatActionType, opts: { spellId?: string; itemId?: string } | undefined, roundLog: string[]): boolean {
    const s = this.store.getState();
    const c = s.combat;
    if (!c || c.hp <= 0) return false;

    let defending = false;
    let retreatSucceeded = false;
    let riskyCast = false;
    let guardParried = false;
    let feedback: CombatFeedback | null = null;

    if (action === 'retreat') {
      // 失衡时 100% 无损安全撤离
      if (c.staggered) {
        retreatSucceeded = true;
        roundLog.push(this.format('explore.combat.log_retreat_safe'));
      } else if (this.rng.next() < (s.archetypeSlots?.passive === 'silent_step' ? 0.95 : 0.8)) {
        retreatSucceeded = true;
        this.effects.dispatch([
          { type: 'modifyStat', target: 'hunger', delta: -3 },
          { type: 'modifyStat', target: 'thirst', delta: -3 },
        ]);
        roundLog.push(this.format('explore.combat.log_retreat_ok'));
      } else {
        roundLog.push(this.format('explore.combat.log_retreat_fail'));
      }
    } else if (action === 'attack') {
      const handId = s.equipment?.hand?.itemId ?? '';
      const handItem = handId ? this.reg.items.tryGet(handId) : undefined;
      const handAtk = handItem?.stats?.attack ?? 0;
      const hasPolearm = Boolean(handItem?.tags?.includes('knockback')) || handId === 'wooden_stick' || handId === 'reinforced_stick' || handId === 'glimmer_staff';
      let minD = 8;
      let maxD = 11;
      if (handId === 'wooden_stick') { minD = 11; maxD = 14; }
      else if (handId === 'reinforced_stick') { minD = 14; maxD = 18; }
      else if (handId === 'glimmer_staff') { minD = 17; maxD = 22; }
      else if (handAtk > 3) { minD = 8 + Math.floor(handAtk / 2); maxD = 11 + Math.floor(handAtk / 2); }
      let dmg = Math.round(this.rng.int(minD, maxD) * this.analysisMul(c.enemyId));
      if (c.staggered) dmg = Math.round(dmg * (1 + STAGGER_DAMAGE_BONUS));
      dmg = applyColdDamage(s, dmg);
      const knockback = hasPolearm && c.distance === 'close' && !c.staggered;
      c.hp = Math.max(0, c.hp - dmg);
      roundLog.push(this.format('explore.combat.log_attack', { damage: dmg }));
      feedback = { shake: 'enemy', float: `-${dmg}`, sound: 'combat_hit' };
      if (handItem?.tags?.includes('glimmer_weapon')) {
        c.fogCounter = Math.max(0, c.fogCounter - 1);
        roundLog.push('微光导棍挥击时散出一圈柔光，雾气聚拢计数 -1。');
      }
      if (knockback) {
        c.distance = 'far';
        roundLog.push(this.format('explore.combat.log_knockback'));
        this.emitFeedback({ shake: 'enemy', float: '击退', sound: 'combat_hit' });
        feedback = { shake: 'enemy', float: `-${dmg}`, sound: 'combat_hit' };
      }
    } else if (action === 'spell') {
      const requested = opts?.spellId ?? COMBAT_SPELLS.glimmer_bolt.id;
      const spellId = requested === 'glimmer_bolt' ? 'micro_bolt' : requested;
      const actives = (s.archetypeSlots?.actives ?? ['micro_bolt', '']).filter(Boolean);
      const allowed = spellId === 'micro_bolt'
        ? (actives.includes('micro_bolt') || (s.learnedSpells ?? []).includes('glimmer_bolt'))
        : actives.includes(spellId);
      if (!allowed) return false;
      const baseMp = ARCHETYPE_SPELLS.find((d) => d.id === spellId)?.mpCost ?? 8;
      const mpCost = effectiveSpellMpCost(s, baseMp);
      if ((s.stats.aether ?? 0) < mpCost) return false;

      if (spellId === 'radiant_ward') {
        this.effects.dispatch([
          { type: 'modifyStat', target: 'aether', delta: -mpCost },
          { type: 'modifyStat', target: 'corruption', delta: -2 },
        ]);
        this.emitFeedback({ sound: 'magic_cast' });
        roundLog.push('一层薄薄的暖白光幕在你身边展开，把灰雾和敌意都挡在了外面。');
        c.wardActive = true;
        this.applySpellGuardTurn(c, roundLog);
        return true;
      }

      if (c.distance === 'close' && !c.staggered) {
        riskyCast = true;
        this.effects.dispatch([{ type: 'modifyStat', target: 'aether', delta: -mpCost }]);
        this.emitFeedback({ sound: 'magic_cast', shake: 'player' });
        this.presentation?.beginStep('enemy');
        const counter = Math.max(1, Math.round(this.rng.int(c.minAtk, c.maxAtk) * 0.5));
        this.effects.dispatch([{ type: 'modifyStat', target: 'hp', delta: -counter }]);
        roundLog.push(this.format('explore.combat.log_cast_interrupted', { damage: counter }));
        c.lastActionWasRiskyCast = true;
        this.commit(c, roundLog);
        this.bus.emit('COMBAT_TURN', { round: c.round, log: roundLog });
        return true;
      }
      this.effects.dispatch([{ type: 'modifyStat', target: 'aether', delta: -mpCost }]);
      this.emitFeedback({ sound: 'magic_cast' });

      if (spellId === 'dispel_pulse') {
        let dmg = Math.round(this.rng.int(10, 14) * this.analysisMul(c.enemyId));
        if (c.staggered) dmg = Math.round(dmg * (1 + STAGGER_DAMAGE_BONUS));
        dmg = applyColdDamage(s, dmg);
        if (c.intent?.kind === 'charge') {
          c.chargeProgress = 0;
          c.intent = this.rollIntent({ ...c, staggered: false });
          roundLog.push(this.format('explore.combat.log_interrupt'));
        }
        this.reducePoise(c, 2, '驱雾震荡重击地面，冲击波震得对方立足不稳（破绽 -2）！');
        c.hp = Math.max(0, c.hp - dmg);
        c.fogCounter = 0;
        roundLog.push(`驱雾震荡炸开一圈清光，造成 ${dmg} 点伤害并驱散了聚拢的灰雾。`);
      } else {
        const spell = COMBAT_SPELLS.glimmer_bolt;
        const base = this.rng.int(spell.minDamage, spell.maxDamage);
        let dmg = base + (c.fogCreature ? spell.bonusVsFogCreature : 0);
        if (c.fogCreature) {
          if (c.intent?.kind === 'charge' && c.chargeProgress > 0) {
            c.chargeProgress = 0;
            c.intent = this.rollIntent({ ...c, staggered: false });
            roundLog.push(this.format('explore.combat.log_interrupt'));
          }
          this.reducePoise(c, 1, null);
        }
        dmg = Math.round(dmg * this.analysisMul(c.enemyId));
        if (c.staggered) dmg = Math.round(dmg * (1 + STAGGER_DAMAGE_BONUS));
        dmg = applyColdDamage(s, dmg);
        c.hp = Math.max(0, c.hp - dmg);
        c.fogCounter = 0;
        roundLog.push(this.format('explore.combat.log_spell', { damage: dmg }));
      }
      feedback = { shake: 'enemy', float: spellId === 'dispel_pulse' ? '破绽 -2' : '驱雾', sound: 'combat_hit' };
    } else if (action === 'defend') {
      defending = true;
      this.effects.dispatch([{ type: 'modifyStat', target: 'aether', delta: 6 }]);
      // 敌方意图为攻击且玩家格挡成功：架开破绽 -1
      if (c.intent?.kind === 'attack') {
        guardParried = true;
        this.reducePoise(c, 1, null);
        roundLog.push(this.format('explore.combat.log_defend', { parry: 1 }));
      } else {
        roundLog.push(this.format('explore.combat.log_defend', { parry: 0 }));
      }
    } else if (action === 'item') {
      const itemId = opts?.itemId;
      if (!itemId || (s.inventory[itemId] ?? 0) <= 0) return false;
      if (itemId === 'fog_powder') {
        this.effects.dispatch([{ type: 'removeItem', itemId: 'fog_powder', count: 1 }]);
        c.fogCounter = 0;
        this.reducePoise(c, 1, null);
        roundLog.push('你把微光驱雾粉迎风撒出，一圈白光散开，聚拢的灰雾散得干干净净！');
      } else {
      const item = this.reg.items.tryGet(itemId);
      if (!item?.useEffects?.length) return false;
      const beforeHp = s.stats.hp;
      const ok = this.effectsUseItem(itemId);
      if (!ok) return false;
      roundLog.push(this.format('explore.combat.log_item', { name: item ? this.reg.t(item.nameKey) : itemId, heal: (this.store.getState().stats.hp ?? beforeHp) - beforeHp }));
      }
    }

    c.defending = false;
    c.wardActive = false;
    if (feedback) this.emitFeedback(feedback);

    // 敌人死亡 -> 胜利结算
    if (c.hp <= 0) {
      this.presentation?.beginStep('roundEnd');
      roundLog.push(this.format('explore.combat.log_victory', { name: this.reg.t(c.nameKey) }));
      c.log = [...c.log, ...roundLog].slice(-30);
      this.finishBattle(c, 'victory', roundLog);
      this.dispatchVictoryLoot(c);
      this.store.mutate((st) => { st.combat = null; });
      this.bus.emit('COMBAT_TURN', { round: c.round, log: roundLog });
      this.presentation?.setResult('victory');
      this.bus.emit('COMBAT_ENDED', { result: 'victory' });
      return true;
    }

    if (retreatSucceeded) {
      this.presentation?.beginStep('roundEnd');
      this.finishBattle(c, 'retreat', roundLog);
      this.store.mutate((st) => { st.combat = null; });
      this.bus.emit('COMBAT_TURN', { round: c.round, log: roundLog });
      this.presentation?.setResult('retreat');
      this.bus.emit('COMBAT_ENDED', { result: 'retreat' });
      return true;
    }

    // 敌人回合结算
    this.presentation?.beginStep('enemy');
    this.enemyTurn(c, roundLog, { defending, guardParried, riskyCast });
    this.presentation?.beginStep('roundEnd');

    const after = this.store.getState();
    if ((after.stats.hp ?? 0) <= 0) {
      // 生命见底不致死：脱出战斗返回宿舍保底 1 HP（极罕见容错）
      roundLog.push(this.format('explore.combat.log_defeat'));
      c.log = [...c.log, ...roundLog].slice(-30);
      this.store.mutate((st) => {
        st.combat = null;
        st.stats.hp = 1;
      });
      this.bus.emit('COMBAT_TURN', { round: c.round, log: roundLog });
      this.presentation?.setResult('defeat');
      this.bus.emit('COMBAT_ENDED', { result: 'defeat' });
      return true;
    }

    // 回合推进：诺亚援护冷却、雾蚀计时、破绽恢复
    // 失衡持续 1 个完整敌方回合：本回合刚失衡时 skip，下个敌方回合结束后恢复满破绽
    c.round += 1;
    if (c.noahSupportCooldown > 0) c.noahSupportCooldown -= 1;
    if (c.staggered) {
      if (c.staggerConsumed) {
        c.staggered = false;
        c.staggerConsumed = false;
        c.poise = c.maxPoise;
      } else {
        c.staggerConsumed = true;
      }
    }
    this.tickFog(c, roundLog);
    c.intent = this.rollIntent(c);
    c.lastActionWasRiskyCast = false;
    this.commit(c, roundLog);
    this.bus.emit('COMBAT_TURN', { round: c.round, log: roundLog });
    return true;
  }

  /** 敌方回合：贴身施法反击 / 普通攻击与雾蚀 / 蓄力释放 / 逼近切换距离 / 诺亚被动减伤 */
  private enemyTurn(c: CombatState, roundLog: string[], ctx: { defending: boolean; guardParried: boolean; riskyCast: boolean }): void {
    // 蓄力意图：本回合推进进度，蓄满释放重击
    if (c.intent?.kind === 'charge') {
      c.chargeProgress += 1;
      if (c.chargeProgress < (c.intent.chargeTurns ?? 1)) {
        roundLog.push(this.format('explore.combat.log_enemy_charging', { name: this.reg.t(c.nameKey) }));
        return;
      }
    }

    // 失衡敌人无法行动（意图已取消）
    if (c.staggered || c.intent?.kind === 'staggered') {
      roundLog.push(this.format('explore.combat.log_enemy_staggered'));
      return;
    }

    // 逼近意图：切换为贴身
    if (c.intent?.kind === 'approach') {
      c.distance = 'close';
      roundLog.push(this.format('explore.combat.log_enemy_approach', { name: this.reg.t(c.nameKey) }));
      return;
    }

    // 贴身施法已被反击打断，敌方本回合不再行动
    if (ctx.riskyCast) return;

    const intent = c.intent;
    // 意图已含时段加成，只有缺少预告伤害时才临时计算。
    let dmg = intent?.damage ?? this.withTideBonus(c, this.rng.int(c.minAtk, c.maxAtk));
    if (ctx.defending) dmg = Math.max(1, Math.floor(dmg / 2));
    if (c.wardActive) dmg = Math.max(1, Math.round(dmg * 0.45));
    if (c.noahCovered && ctx.defending) dmg = Math.max(1, Math.round(dmg * 0.7));

    // 诺亚态度被动保护：即将承受高伤重击或生命低于 30% 时减半（每场 1 次）
    const hpBefore = this.store.getState().stats.hp ?? 0;
    const passiveTrigger =
      !c.noahPassiveUsed &&
      this.noahCompanion() &&
      this.noahAttitudeHigh() &&
      ((intent?.kind === 'charge' && dmg >= 10) || hpBefore < 100 * NOAH_PASSIVE_HP_RATIO);
    if (passiveTrigger) {
      dmg = Math.max(1, Math.floor(dmg / 2));
      c.noahPassiveUsed = true;
      roundLog.push(this.format('explore.combat.log_noah_protect'));
      this.emitFeedback({ sound: 'toast_unlock' });
    }

    const effects: Effect[] = [{ type: 'modifyStat', target: 'hp', delta: -dmg }];
    this.effects.dispatch(effects);
    roundLog.push(this.format(intent?.kind === 'charge' ? 'explore.combat.log_enemy_heavy' : 'explore.combat.log_enemy_hit', { name: this.reg.t(c.nameKey), damage: dmg }));
    this.emitFeedback({ shake: 'player', float: `-${dmg}`, sound: 'combat_hit' });

    // 敌方附带雾蚀走外套联动
    const corruption = (intent?.corruption ?? c.corruptionOnHit) * (c.wardActive ? 0.25 : 1);
    this.takeCorruption(corruption, roundLog, 'hit');

    // 蓄力释放后重置意图
    if (intent?.kind === 'charge') {
      c.intent = null;
    }
  }

  /** 破绽削减：归零时进入失衡（取消意图、伤害 +30%、可无损撤退） */
  private reducePoise(c: CombatState, delta: number, logText: string | null): void {
    if (c.staggered) return;
    c.poise = Math.max(0, c.poise - delta);
    if (logText) this.pushLog(c, logText);
    if (c.poise <= 0) {
      c.staggered = true;
      c.intent = { kind: 'staggered', label: this.format('explore.combat.intent_staggered') };
      c.chargeProgress = 0;
      this.pushLog(c, this.format('explore.combat.log_stagger'));
      this.emitFeedback({ shake: 'enemy', float: '破防失衡', sound: 'toast_unlock' });
    }
  }

  /** 每满 fogCounterMax 回合结算一次基础 2 点环境雾蚀，不在此处预乘时段倍率。 */
  private tickFog(c: CombatState, roundLog: string[]): void {
    c.fogCounter += 1;
    if (c.fogCounter >= c.fogCounterMax) {
      c.fogCounter = 0;
      this.takeCorruption(2, roundLog, 'fog');
    }
  }

  /** 战斗结束（胜利/安全撤离）时结算诺亚合作计数 */
  private finishBattle(c: CombatState, _result: 'victory' | 'retreat', _log: string[]): void {
    if (this.noahCompanion() && (c.noahCovered || c.noahSupported)) {
      this.effects.dispatch([{ type: 'attitudeCounter', npcId: 'noah', counter: 'noahCoopSurviveCount', delta: 1 }]);
    }
  }

  /** 胜利战利品 + 首胜成就 */
  private dispatchVictoryLoot(c: CombatState): void {
    const entry = this.store.getState().enemyAnalysis[c.enemyId] ?? { enemyId: c.enemyId, encounters: 0, defeats: 0, clueCount: 0 };
    entry.defeats += 1;
    this.store.mutate((st) => { st.enemyAnalysis[c.enemyId] = entry; });
    const effects: Effect[] = [];
    if (c.lootItemId) effects.push({ type: 'addItem', itemId: c.lootItemId, count: c.lootCount || 1 });
    const alreadyWon = Boolean(this.store.getState().player.flags.first_combat_won);
    if (!alreadyWon) {
      effects.push({ type: 'setFlag', key: 'first_combat_won', value: true });
      effects.push({ type: 'unlockAchievement', id: 'ach_first_combat' });
    }
    if (effects.length) this.effects.dispatch(effects);
  }

  private pushLog(c: CombatState, text: string): void {
    this.presentation?.directLog(text);
    c.log = [...c.log, text].slice(-30);
  }

  private commit(c: CombatState, roundLog: string[]): void {
    if (roundLog.length) c.log = [...c.log, ...roundLog].slice(-30);
    this.store.mutate((st) => {
      if (st.combat) st.combat = { ...c };
    });
  }

  private effectsUseItem(itemId: string): boolean {
    this.effects.dispatch([{ type: 'useItem', itemId }]);
    return true;
  }


  private format(key: string, params?: Record<string, string | number>): string {
    return this.reg.t(key, params);
  }

  getState(): GameState {
    return this.store.getState();
  }
}
