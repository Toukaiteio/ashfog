import type { Effect } from '../types';
import type { GameState } from '../types';
import type { GameEngine } from '../GameEngine';
import type { ExploreCardDefV2, ExploreChoiceDef, RegionDayModifier, TraitId } from './config';
import { ARCHETYPE_SPELLS, EXPLORE_REGION_IDS, LORE_FRAGMENT_SETS, isSpellUnlocked, regionMetaById } from './config';
import { EXPLORE_CARDS_V2 } from './cardsSeed';
import { grantLoreFragment, recordEnemyClue, recordEnemyEncounter } from './npcEco';

export interface ExploreDeckStateV2 {
  /** 区域 ID（region 模式）或特殊模式标识 */
  regionId: string;
  mode: 'region' | 'foothold' | 'evac';
  dayModifier: RegionDayModifier;
  queue: string[];
  done: number;
  total: number;
  currentCardId: string | null;
  /** 结算态展示文本（普通卡为结果文本；撤离卡为剧情过渡句） */
  resultText: string | null;
  resultItems: string[];
  /** 额外提示（如探索度 50%/100% 奖励、特质解锁提示） */
  resultNotes: string[];
  /** 撤离/前往下一个节点：点击 [ 继续 ] 时执行 */
  pendingGotoNodeId: string | null;
  /** 是否因选项触发了卡内战斗（战斗结束后回填 resultText） */
  pendingCombat: boolean;
  /** 当前卡开战时的敌人与结果上下文（战斗胜利后发放 loot） */
  pendingCombatLoot: { itemId: string; count: number }[];
  tainted: boolean;
  injected: string[];
}

export function cardById(id: string): ExploreCardDefV2 | undefined {
  const found = EXPLORE_CARDS_V2.find((c) => c.id === id);
  return found;
}

export function timePhase(timeMinutes: number): 'day' | 'dusk' | 'night' {
  const mins = ((Math.floor(timeMinutes) % 1440) + 1440) % 1440;
  if (mins >= 6 * 60 && mins < 16 * 60) return 'day';
  if (mins >= 16 * 60 && mins < 19 * 60) return 'dusk';
  return 'night';
}

function currentDay(s: GameState): number {
  return Math.floor(s.time / 1440) + 1;
}

export function weightRatio(s: GameState): number {
  const load = s.stats.load ?? 0;
  const maxLoad = 30;
  return Math.min(1.5, load / maxLoad);
}

export function hasTrait(s: GameState, trait: TraitId): boolean {
  return Boolean(s.playerTraits?.includes(trait) || s.player.flags[`trait_${trait}`]);
}

function attitudeRank(s: GameState, npcId: string): number {
  const npc = s.npcs[npcId];
  if (!npc) return 0;
  const map: Record<string, number> = { friend: 1, above_friend: 2, like: 3, adore: 4 };
  if (npc.attitudeStage && map[npc.attitudeStage]) return map[npc.attitudeStage];
  const v = npc.attitude ?? npc.affection ?? 0;
  if (v >= 95) return 4;
  if (v >= 70) return 3;
  if (v >= 60) return 2;
  return 1;
}

export function isNoahComaPresent(s: GameState): boolean {
  const noah = s.npcs.noah;
  return Boolean(noah && noah.status === 'coma' && !noah.permanentlyRemoved && !s.player.flags.noah_permanently_removed);
}

export function isNoahAwake(s: GameState): boolean {
  const noah = s.npcs.noah;
  return Boolean(noah?.isCompanion && noah.status === 'normal' && !noah.permanentlyRemoved);
}

/** 选项是否满足条件 */
export function choiceAllowedV2(s: GameState, choice: ExploreChoiceDef): boolean {
  const cond = choice.condition;
  if (!cond) return true;
  if (cond.itemId && (s.inventory[cond.itemId] ?? 0) <= 0) return false;
  if (cond.equipSlotItemId) {
    const eq = s.equipment?.[cond.equipSlotItemId.slot as keyof typeof s.equipment];
    // 短杖系列通用替代（加固短杖 / 微光导棍可替代包铁短杖功能）
    if (eq?.itemId !== cond.equipSlotItemId.itemId) {
      if (cond.equipSlotItemId.itemId === 'wooden_stick' && (eq?.itemId === 'reinforced_stick' || eq?.itemId === 'glimmer_staff')) {
        // 兼容短杖改件
      } else return false;
    }
  }
  const { actives, passive } = equippedArchetypes(s);
  if (cond.equippedSpellId && !actives.includes(cond.equippedSpellId)) return false;
  if (cond.equippedPassiveId && passive !== cond.equippedPassiveId) return false;
  if (cond.traitId && !hasTrait(s, cond.traitId)) return false;
  if (cond.requiresNoahAwake && !isNoahAwake(s)) return false;
  if (cond.requiresNoahComa && !isNoahComaPresent(s)) return false;
  if (cond.minAttitudeStage) {
    const noahRank = attitudeRank(s, 'noah');
    const rankMap: Record<string, number> = { friend: 1, above_friend: 2, like: 3, adore: 4 };
    if (noahRank < (rankMap[cond.minAttitudeStage] ?? 0)) return false;
  }
  if (cond.npcAttitude && attitudeRank(s, cond.npcAttitude.npcId) < ( { friend: 1, above_friend: 2, like: 3, adore: 4 }[cond.npcAttitude.minStage] ?? 1 )) return false;
  if (cond.requiresFlag && !s.player.flags[cond.requiresFlag]) return false;
  if (cond.notFlag && s.player.flags[cond.notFlag]) return false;
  if (cond.dayLimitKey && Number(s.player.flags[cond.dayLimitKey] ?? 0) === currentDay(s)) return false;
  if (cond.cooldownReady) {
    const last = Number(s.player.flags[cond.cooldownReady.key] ?? -100000);
    if (s.time - last < cond.cooldownReady.minutes) return false;
  }
  if (cond.consumeItems) {
    for (const { itemId, count } of cond.consumeItems) {
      if ((s.inventory[itemId] ?? 0) < count) return false;
    }
  }
  if (cond.consumeMp && (s.stats.aether ?? 0) < cond.consumeMp) return false;
  return true;
}

/** 判断卡片自身门槛是否允许进入候选（权重条件与硬条件分开处理） */
function cardHardConditionMet(s: GameState, card: ExploreCardDefV2): boolean {
  const cond = card.condition;
  if (!cond) return true;
  if (cond.requiresFlag && !s.player.flags[cond.requiresFlag]) return false;
  if (cond.notFlag && s.player.flags[cond.notFlag]) return false;
  if (cond.requiresNoahAwake && !isNoahAwake(s)) return false;
  if (cond.requiresNoahComa !== undefined) {
    if (cond.requiresNoahComa && !isNoahComaPresent(s)) return false;
    if (!cond.requiresNoahComa && isNoahComaPresent(s)) return false;
  }
  if (card.onceFlag && s.player.flags[card.onceFlag]) return false;
  return true;
}

function cardWeight(s: GameState, card: ExploreCardDefV2, modifier: RegionDayModifier): number {
  let w = card.weight;
  const cond = card.condition;
  if (cond?.maxOuterwearDurability !== undefined) {
    const dur = s.equipment?.outerwear?.durability ?? 100;
    if (dur <= cond.maxOuterwearDurability) w = Math.max(w, 6) * 4;
    else return 0;
  }
  if (cond?.minWeightRatio !== undefined) {
    if (weightRatio(s) >= cond.minWeightRatio) w = Math.max(w, 6) * 4;
    else return 0;
  }
  if (cond?.minPollution !== undefined && card.id !== 'common_ear_ringing') {
    if ((s.stats.corruption ?? 0) >= cond.minPollution) w = Math.max(w, 5) * 3;
    else return 0;
  }
  if (card.minTimePhase && timePhase(s.time) !== card.minTimePhase) {
    // 夜晚限定卡白天也能出现但权重极低；反之白天卡夜晚权重略降
    if (timePhase(s.time) === 'night' && card.minTimePhase === 'night') return 0;
    w *= 0.35;
  }
  if (card.kind === 'encounter' && modifier === 'high_threat') w = Math.round(w * 1.7);
  if (card.kind === 'event' && modifier === 'rich_loot') w = Math.round(w * 1.5);
  if (card.kind === 'anomaly' && modifier === 'dense_fog') w = Math.round(w * 1.5);
  if (card.tags.includes('线索') && modifier === 'rare_trace') w = Math.round(w * 2);
  return w;
}

function drawWeighted(ids: string[], s: GameState, modifier: RegionDayModifier, rng: () => number, exclude: Set<string>): string | null {
  const pool = ids.filter((id) => {
    if (exclude.has(id)) return false;
    const c = cardById(id);
    return c ? cardHardConditionMet(s, c) : false;
  });
  if (pool.length === 0) return null;
  const weights = pool.map((id) => cardWeight(s, cardById(id)!, modifier));
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) {
    return pool[0];
  }
  let roll = rng() * total;
  for (let i = 0; i < pool.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}

/** 组装单趟 6~7 张卡堆：隐藏线索(1~2) + 地区专属(3~4) + 通用(2) + 尾卡(1) */
export function buildDeckV2(regionId: string, s: GameState, rng: () => number, modifier: RegionDayModifier): ExploreDeckStateV2 {
  const deck: string[] = [];
  const exclude = new Set<string>();
  const runCount = (s.exploreRunCount ?? 0) + 1;
  const cooldowns = s.exploreCardCooldowns ?? {};

  // 1. 隐藏线索优先槽（1~2 槽）
  for (const set of LORE_FRAGMENT_SETS) {
    if (set.targetRegionId !== regionId) continue;
    if (s.player.flags[`${set.unlockCardId}_done`]) continue;
    const ready = Boolean(s.player.flags[`lore_${set.setId}_ready`]);
    if (!ready) continue;
    const hidden = cardById(set.unlockCardId);
    if (hidden && cardHardConditionMet(s, hidden)) {
      deck.push(set.unlockCardId);
      exclude.add(set.unlockCardId);
      break;
    }
  }

  // 2. 地区专属槽 3~4 张（未完成一次性地标优先；冷却中的卡跳过）
  const regionCount = 3 + Math.floor(rng() * 2);
  const regionCandidates = EXPLORE_CARDS_V2.filter((c) => {
    if (c.pool !== 'region' || !c.regionIds?.includes(regionId) || c.isTail) return false;
    const cd = c.cooldownRuns ?? 0;
    const lastUsed = cooldowns[c.id] ?? -999;
    if (cd > 0 && runCount - lastUsed <= cd) return false;
    return true;
  });

  // 优先抽取未完成地标
  const landmarkIds = regionCandidates
    .filter((c) => c.kind === 'landmark' && (!c.onceFlag || !s.player.flags[c.onceFlag]) && cardHardConditionMet(s, c))
    .map((c) => c.id);
  if (landmarkIds.length > 0) {
    const pick = landmarkIds[Math.floor(rng() * landmarkIds.length)];
    deck.push(pick);
    exclude.add(pick);
  }

  let guard = 0;
  while (deck.length < regionCount && guard < 30) {
    guard += 1;
    const poolIds = regionCandidates.map((c) => c.id);
    const id = drawWeighted(poolIds, s, modifier, rng, exclude);
    if (!id) break;
    deck.push(id);
    exclude.add(id);
  }

  // 3. 通用卡槽 2 张（状态动态加权 + 污染 >= 55 混入耳边的重音）
  const commonCards = EXPLORE_CARDS_V2.filter((c) => c.pool === 'common' && c.id !== 'common_ear_ringing').map((c) => c.id);
  if ((s.stats.corruption ?? 0) >= 55 && !exclude.has('common_ear_ringing')) {
    deck.push('common_ear_ringing');
    exclude.add('common_ear_ringing');
  }
  guard = 0;
  while (exclude.size - (deck.includes('common_ear_ringing') ? 1 : 0) >= 0 && deck.length < regionCount + 2 && guard < 30) {
    guard += 1;
    const id = drawWeighted(commonCards, s, modifier, rng, exclude);
    if (!id) break;
    deck.push(id);
    exclude.add(id);
  }

  // 4. 收束尾卡 1 张
  const tailCards = EXPLORE_CARDS_V2.filter((c) => c.pool === 'region' && c.regionIds?.includes(regionId) && c.isTail && cardHardConditionMet(s, c) && !exclude.has(c.id));
  if (tailCards.length > 0) {
    const tail = tailCards[Math.floor(rng() * tailCards.length)];
    deck.push(tail.id);
    exclude.add(tail.id);
  }

  const finalDeck = deck.slice(0, 8);
  return {
    regionId,
    mode: 'region',
    dayModifier: modifier,
    queue: finalDeck.slice(1),
    done: 0,
    total: finalDeck.length,
    currentCardId: finalDeck[0] ?? null,
    resultText: null,
    resultItems: [],
    resultNotes: [],
    pendingGotoNodeId: null,
    pendingCombat: false,
    pendingCombatLoot: [],
    tainted: false,
    injected: [],
  };
}

/** 组装驻地突发小牌组（1~3 张） */
export function buildFootholdDeck(s: GameState, rng: () => number): ExploreDeckStateV2 {
  const pool = EXPLORE_CARDS_V2.filter((c) => c.pool === 'foothold' && cardHardConditionMet(s, c)).map((c) => c.id);
  const picked: string[] = [];
  const exclude = new Set<string>();
  const dark = s.vigilLight === 'dark';
  const count = dark ? 3 : s.vigilLight === 'dim' ? 2 : 1;
  for (let i = 0; i < count && i < pool.length; i++) {
    const id = drawWeighted(pool, s, 'normal', rng, exclude);
    if (id) {
      picked.push(id);
      exclude.add(id);
    }
  }
  return {
    regionId: 'foothold',
    mode: 'foothold',
    dayModifier: 'normal',
    queue: picked.slice(1),
    done: 0,
    total: picked.length,
    currentCardId: picked[0] ?? null,
    resultText: null,
    resultItems: [],
    resultNotes: [],
    pendingGotoNodeId: null,
    pendingCombat: false,
    pendingCombatLoot: [],
    tainted: false,
    injected: [],
  };
}

/** 组装单卡剧情队列（征兆卡 / 撤离 4 连卡） */
export function buildStoryDeck(cardIds: string[], _s: GameState): ExploreDeckStateV2 {
  const valid = cardIds.filter((id) => Boolean(cardById(id)));
  return {
    regionId: 'story',
    mode: 'evac',
    dayModifier: 'normal',
    queue: valid.slice(1),
    done: 0,
    total: valid.length,
    currentCardId: valid[0] ?? null,
    resultText: null,
    resultItems: [],
    resultNotes: [],
    pendingGotoNodeId: null,
    pendingCombat: false,
    pendingCombatLoot: [],
    tainted: false,
    injected: [],
  };
}

/** 选项效果 → Effect 列表（修正外套耐久增量方向） */
export function choiceEffectsToEffectList(choice: ExploreChoiceDef, s?: GameState): Effect[] {
  const fx = choice.effects;
  const effects: Effect[] = [];
  if (fx.timeMins && fx.timeMins > 0) effects.push({ type: 'advanceTime', minutes: Math.round(fx.timeMins) });
  if (fx.hp) effects.push({ type: 'modifyStat', target: 'hp', delta: fx.hp });
  if (fx.mp) effects.push({ type: 'modifyStat', target: 'aether', delta: fx.mp });
  if (fx.hunger) effects.push({ type: 'modifyStat', target: 'hunger', delta: fx.hunger });
  if (fx.thirst) effects.push({ type: 'modifyStat', target: 'thirst', delta: fx.thirst });
  if (fx.nutrition) effects.push({ type: 'modifyStat', target: 'nutrition', delta: fx.nutrition });
  if (fx.pollution) effects.push({ type: 'modifyStat', target: 'corruption', delta: fx.pollution });

  // 消耗品按 id 合并取最大值，避免 condition 与 effects 同时声明时扣两次
  const consume = new Map<string, number>();
  for (const c of choice.condition?.consumeItems ?? []) consume.set(c.itemId, Math.max(consume.get(c.itemId) ?? 0, c.count));
  for (const c of fx.consumeItems ?? []) consume.set(c.itemId, Math.max(consume.get(c.itemId) ?? 0, c.count));
  for (const [itemId, count] of consume) effects.push({ type: 'removeItem', itemId, count });

  if (fx.loot) {
    for (const l of fx.loot) effects.push({ type: 'addItem', itemId: l.itemId, count: l.count });
  }
  if (fx.outerwearDurability) {
    const cur = s?.equipment?.outerwear?.durability ?? 100;
    effects.push({ type: 'setEquipmentDurability', slot: 'outerwear', durability: cur + fx.outerwearDurability });
  }
  if (fx.setFlags) for (const f of fx.setFlags) effects.push({ type: 'setFlag', key: f, value: true });
  if (fx.noahAttitudeDelta) effects.push({ type: 'modifyNpcAttitude', npcId: 'noah', delta: fx.noahAttitudeDelta, source: 'explore_card' });
  if (fx.npcAttitude) effects.push({ type: 'modifyNpcAttitude', npcId: fx.npcAttitude.npcId, delta: fx.npcAttitude.delta, source: 'explore_card' });
  return effects;
}

export function equippedArchetypes(s: GameState): { actives: string[]; passive: string } {
  const actives = (s.archetypeSlots?.actives ?? ['micro_bolt', '']).filter(Boolean);
  const passive = s.archetypeSlots?.passive ?? '';
  return { actives, passive };
}

export function effectiveSpellMpCost(s: GameState, baseMp: number): number {
  return Math.max(2, baseMp - (hasTrait(s, 'mana_focus') ? 2 : 0));
}

/** 撤离阶段对应的下一张连续剧情卡 */
export function storyCardForEvacStep(step: number): string | null {
  switch (step) {
    case 4: return 'evac_run_2_light';
    case 5: return 'evac_run_3_split';
    case 6: return 'evac_run_4_lost';
    default: return null;
  }
}

/** 运行时双层事件卡堆引擎（统一接管 12 区域、驻地突发、撤离冲散） */
export class ExploreDeckEngineV2 {
  constructor(private readonly engine: GameEngine) {}

  get state(): ExploreDeckStateV2 | null {
    return this.engine.store.getState().exploreDeckV2 ?? null;
  }

  currentCard(): ExploreCardDefV2 | null {
    const st = this.state;
    if (!st?.currentCardId) return null;
    return cardById(st.currentCardId) ?? null;
  }

  inResult(): boolean {
    return Boolean(this.state?.resultText);
  }

  visibleChoices(): ExploreChoiceDef[] {
    const st = this.state;
    const card = this.currentCard();
    if (!st || !card || st.resultText || st.pendingCombat) return [];
    const s = this.engine.store.getState();
    return card.choices.filter((c) => choiceAllowedV2(s, c));
  }

  enterRegion(regionId: string): void {
    if (!EXPLORE_REGION_IDS.has(regionId)) return;
    if (regionId === 'rooftop' && (this.engine.store.getState().inventory.dorm_spare_key ?? 0) <= 0) return;
    if (regionId === 'corridor_dorm' && (this.engine.store.getState().inventory.dorm_spare_key ?? 0) > 0) {
      this.engine.store.mutate((st) => { st.player.flags.can_unlock_307 = true; });
    }
    const s = this.engine.store.getState();
    // 若当前已在该区域的卡堆且尚未完成则保持现场（保存再进入由 state 恢复）
    if (s.exploreDeckV2 && s.exploreDeckV2.mode === 'region' && s.exploreDeckV2.regionId === regionId) return;
    const modifier = s.npcDynamic.hallScoutingByRegion?.[regionId] ?? 'normal';
    const deck = buildDeckV2(regionId, s, () => this.engine.rng.next(), modifier);
    this.engine.store.mutate((st) => {
      st.exploreDeckV2 = deck;
      st.exploreRunCount = (st.exploreRunCount ?? 0) + 1;
    });
    this.engine.bus.emit('EXPLORE_CARD_ADVANCED', {});
  }

  /** 打开驻地突发卡小牌组（守夜低耗/熄灯时入夜触发） */
  openFootholdDeck(): boolean {
    const s = this.engine.store.getState();
    if (s.combat) return false;
    const deck = buildFootholdDeck(s, () => this.engine.rng.next());
    if (!deck.currentCardId) return false;
    this.engine.store.mutate((st) => {
      st.exploreDeckV2 = deck;
    });
    this.engine.bus.emit('EXPLORE_CARD_ADVANCED', {});
    return true;
  }

  openStoryDeck(cardIds: string[]): boolean {
    const s = this.engine.store.getState();
    if (s.combat) return false;
    const deck = buildStoryDeck(cardIds, s);
    if (!deck.currentCardId) return false;
    this.engine.store.mutate((st) => {
      st.exploreDeckV2 = deck;
    });
    this.engine.bus.emit('EXPLORE_CARD_ADVANCED', {});
    return true;
  }

  leaveRegion(): void {
    this.engine.store.mutate((st) => {
      st.exploreDeckV2 = null;
    });
  }

  choose(choiceId: string): boolean {
    const st = this.state;
    const card = this.currentCard();
    if (!st || !card || st.resultText || st.pendingCombat || this.engine.store.getState().combat) return false;
    const choice = card.choices.find((c) => c.id === choiceId);
    if (!choice) return false;
    const s = this.engine.store.getState();
    if (!choiceAllowedV2(s, choice)) return false;

    const fx = choice.effects;
    // 快速拆拣被动：翻找耗时缩短 20%，概率额外翻出轻零件
    const passiveEff = equippedArchetypes(s).passive;
    let effectiveFx = fx;
    if (passiveEff === 'field_salvage' && fx.timeMins && fx.timeMins >= 8) {
      effectiveFx = { ...fx, timeMins: Math.max(3, Math.round(fx.timeMins * 0.8)) };
    }
    const effChoice: ExploreChoiceDef = { ...choice, effects: effectiveFx };
    let bonusSalvageLoot: { itemId: string; count: number } | undefined;
    const effects = choiceEffectsToEffectList(effChoice, s);
    if (passiveEff === 'field_salvage' && fx.loot && fx.loot.length > 0 && this.engine.rng.next() < 0.45) {
      const bonusItem = this.engine.rng.next() < 0.5 ? 'mat_metal' : 'mat_dust';
      effects.push({ type: 'addItem', itemId: bonusItem, count: 1 });
    }

    // 静默步降低噪音塞牌概率
    let injectIds = [...(fx.injectCardIds ?? [])];
    const passive = equippedArchetypes(s).passive;
    if (passive === 'silent_step' && injectIds.length > 0 && this.engine.rng.next() < 0.65) {
      injectIds = [];
    }
    // 高处观望：室外探索若塞牌，提供安全规避几率
    if (injectIds.length > 0 && hasTrait(s, 'high_watch') && this.engine.rng.next() < 0.3) {
      injectIds = [];
    }

    // 战斗类选项延迟结算文本（战斗结束后再进结算态）
    if (fx.startEncounter) {
      this.engine.store.mutate((st) => {
        const d = st.exploreDeckV2;
        if (!d) return;
        d.pendingCombat = true;
        d.pendingCombatLoot = fx.loot ? [...fx.loot] : [];
        d.currentCardId = card.id;
        d.tainted = true;
      });
      // 非战斗部分的效果（时间/污染/物资等）照常派发；遭遇卡本身的时间在战斗结束后再推进少量
      const nonTime = effects.filter((e) => e.type !== 'advanceTime');
      this.engine.effects.dispatch(nonTime);
      if (fx.setFlags) {
        // 已包含在 effects 中
      }
      this.applyPostEffects(card, choice, fx, injectIds, false);
      this.engine.combat.start(fx.startEncounter.enemyId, 0, {
        distance: fx.startEncounter.startDistance,
        poisePenalty: fx.startEncounter.enemyPoisePenalty,
      });
      recordEnemyEncounter(this.engine, fx.startEncounter.enemyId, false);
      this.engine.bus.emit('EXPLORE_CARD_RESOLVED', { cardId: card.id, choiceId });
      return true;
    }

    this.engine.effects.dispatch(effects);
    this.applyPostEffects(card, choice, bonusSalvageLoot ? { ...fx, loot: [...(fx.loot ?? []), bonusSalvageLoot] } : fx, injectIds, true);
    return true;
  }

  private applyPostEffects(card: ExploreCardDefV2, _choice: ExploreChoiceDef, fxOverride: ExploreChoiceDef['effects'], injectIds: string[], finalizeResult: boolean): void {
    const fx = fxOverride;
    const engine = this.engine;

    if (fx.noahCorruption) engine.simulation.modifyNoahCorruption(fx.noahCorruption);
    if (fx.fragmentId) grantLoreFragment(engine, fx.fragmentId);
    if (fx.clueEnemyId || fx.startEncounter) {
      const target = fx.clueEnemyId ?? fx.startEncounter?.enemyId;
      if (target) recordEnemyClue(engine, target, fx.clueCount ?? 1);
    } else if (fx.clueCount && fx.clueEnemyId) {
      recordEnemyClue(engine, fx.clueEnemyId, fx.clueCount);
    }

    if (fx.grantTrait) this.grantPlayerTrait(fx.grantTrait);

    // 非战斗即时处理 / 撤离卡推进
    let nextQueueOverride: string[] | null = null;
    if (fx.advanceEvacStage) {
      const nextStep = fx.advanceEvacStage;
      engine.store.mutate((st) => {
        st.evacStep = nextStep;
      });
      if (nextStep >= 8) {
        engine.store.mutate((st) => {
          st.player.flags.exile_started = true;
        });
      }
      const nextStory = storyCardForEvacStep(nextStep);
      if (nextStory) nextQueueOverride = [nextStory];
    }

    if (finalizeResult) {
      this.finalizeCardResult(card, fx.resultText, fx.loot ?? [], fx.progressGain, nextQueueOverride, fx.gotoNodeId ?? null, injectIds);
    } else if (injectIds.length > 0) {
      engine.store.mutate((st) => {
        const d = st.exploreDeckV2;
        if (!d) return;
        d.queue = this.spliceInject(d.queue, injectIds, d.injected);
      });
    }
  }

  private spliceInject(queue: string[], injectIds: string[], already: string[]): string[] {
    const next = [...queue];
    for (const id of injectIds) {
      if (already.includes(id)) continue;
      const at = id === 'common_chase_shadow' ? 0 : Math.min(next.length, 1 + Math.floor(this.engine.rng.next() * 2));
      next.splice(at, 0, id);
      already.push(id);
    }
    return next;
  }

  private finalizeCardResult(
    card: ExploreCardDefV2,
    resultText: string,
    loot: { itemId: string; count: number }[],
    progressGain: number | undefined,
    nextQueueOverride: string[] | null,
    gotoNodeId: string | null,
    injectIds: string[],
  ): void {
    const engine = this.engine;
    const st = this.state;
    if (!st) return;
    const notes: string[] = [];
    const itemsShown = loot.map((l) => l.itemId);

    // 冷却记录
    const cardCooldown = card.cooldownRuns ?? 0;
    engine.store.mutate((s) => {
      if (cardCooldown > 0) {
        s.exploreCardCooldowns = { ...(s.exploreCardCooldowns ?? {}), [card.id]: s.exploreRunCount ?? 1 };
      }
      if (card.onceFlag) s.player.flags[card.onceFlag] = true;
      if (card.id === 'hidden_tower_record') s.player.flags.hidden_tower_record_done = true;
      if (card.id === 'hidden_sorting_corner') s.player.flags.hidden_sorting_corner_done = true;
      if (card.id === 'hidden_guard_stash') s.player.flags.hidden_guard_stash_done = true;
    });

    // 探索度推进（仅 region 模式且非撤离卡）
    if (st.mode === 'region' && EXPLORE_REGION_IDS.has(st.regionId)) {
      const meta = regionMetaById(st.regionId);
      const curProg = engine.store.getState().regionIntel[st.regionId]?.exploration ?? 0;
      const gain = progressGain ?? (card.kind === 'landmark' ? 25 : card.kind === 'encounter' ? 16 : 14);
      const nextProg = Math.min(100, curProg + gain);
      engine.effects.dispatch([
        { type: 'updateRegionIntel', regionId: st.regionId, intelLevel: 'visited', exploration: nextProg },
      ]);
      if (meta) {
        if (curProg < 50 && nextProg >= 50) {
          engine.effects.dispatch(meta.fiftySupply.map((i) => ({ type: 'addItem', itemId: i.itemId, count: i.count }) as Effect));
          itemsShown.push(...meta.fiftySupply.map((i) => i.itemId));
          notes.push('翻找过的地方越来越多了。补给已经放进包里。');
        }
        if (curProg < 100 && nextProg >= 100) {
          if (meta.trait) this.grantPlayerTrait(meta.trait);
          notes.push(st.regionId.length % 2 === 0 ? '这里已经没有什么东西了。' : '能翻的地方都已经翻完了。');
          if (meta.traitName) notes.push(`获得随身特质「${meta.traitName}」：${meta.traitDesc ?? ''}`);
        }
      }
    }

    // 若超能力重复奖励过滤
    const dedupItems = [...new Set(itemsShown)];

    engine.store.mutate((s) => {
      const d = s.exploreDeckV2;
      if (!d) return;
      if (!d.pendingCombat) {
        d.done += 1;
      }
      if (nextQueueOverride) {
        d.queue = [...nextQueueOverride, ...d.queue.filter((id) => !nextQueueOverride!.includes(id))];
      } else if (injectIds.length > 0) {
        d.queue = this.spliceInject(d.queue, injectIds, d.injected);
      }
      d.resultText = resultText;
      d.resultItems = dedupItems;
      d.resultNotes = notes;
      d.pendingGotoNodeId = gotoNodeId;
      d.pendingCombat = false;
    });

    this.engine.bus.emit('EXPLORE_CARD_RESOLVED', { cardId: card.id, choiceId: 'done' });
  }

  grantPlayerTrait(trait: TraitId): void {
    this.engine.store.mutate((s) => {
      if (!s.playerTraits) s.playerTraits = [];
      if (!s.playerTraits.includes(trait)) s.playerTraits.push(trait);
      s.player.flags[`trait_${trait}`] = true;
    });
  }

  advance(): boolean {
    const st = this.state;
    if (!st || !st.resultText) return false;
    const gotoNode = st.pendingGotoNodeId;
    const next = st.queue[0] ?? null;

    this.engine.store.mutate((s) => {
      const d = s.exploreDeckV2;
      if (!d) return;
      d.queue = d.queue.slice(1);
      d.currentCardId = next;
      d.resultText = null;
      d.resultItems = [];
      d.resultNotes = [];
      d.pendingGotoNodeId = null;
      d.total = d.done + d.queue.length + (next ? 1 : 0);
    });

    if (gotoNode && this.engine.reg.nodes.has(gotoNode)) {
      if (gotoNode === 'exile_drain_room') {
        this.onEnterExile();
      } else {
        this.engine.effects.dispatch([{ type: 'gotoNode', nodeId: gotoNode }]);
      }
      return true;
    }
    if (!next && st.mode !== 'region') {
      this.leaveRegion();
      return false;
    }
    this.engine.bus.emit('EXPLORE_CARD_ADVANCED', {});
    return next !== null;
  }

  /** 进入灰雾流亡期：切换落脚点，校准启动便携式微型锚灯 */
  onEnterExile(): void {
    const exileEffects: Effect[] = [
      { type: 'setFlag', key: 'exile_started', value: true },
      { type: 'setFlag', key: 'evac_run_done', value: true },
    ];
    if ((this.engine.store.getState().inventory.anchor_lamp ?? 0) <= 0) {
      exileEffects.push({ type: 'addItem', itemId: 'anchor_lamp', count: 1 });
    }
    this.engine.effects.dispatch(exileEffects);
    const mpEnough = (this.engine.store.getState().stats.aether ?? 0) >= 5;
    this.engine.effects.dispatch([
      { type: 'modifyStat', target: 'aether', delta: mpEnough ? -5 : 0 },
      { type: 'modifyStat', target: 'corruption', delta: -8 },
    ]);
    this.engine.store.mutate((st) => {
      st.evacStep = 8;
      st.player.flags.exile_anchor_lit = true;
      st.dormLampFuelHours = Math.max(st.dormLampFuelHours, 24);
      st.locationId = 'exile_drain_room';
      st.player.flags.current_foothold_name = '旧排水石室 · 临时死角';
    });
    this.engine.store.mutate((st) => {
      st.exploreDeckV2 = null;
    });
    // 确保位置状态一致（若上方 gotoNode 尚未执行）
    this.engine.store.mutate((st) => {
      st.locationId = 'exile_drain_room';
    });
    // 写入流亡期两条叙事文本
    const keys = ['expansion.evac.exile_start', 'expansion.evac.exile_anchor'];
    keys.forEach((k, i) => this.engine.appendLog(k, 'narrative', undefined, i === 0));
    this.enterRegion('drain_stone_room');
    this.engine.bus.emit('EXILE_STARTED', {});
  }

  onCombatEnded(result: 'victory' | 'retreat' | 'defeat'): void {
    const st = this.state;
    if (!st || !st.pendingCombat) return;
    const card = this.currentCard();
    const loot = st.pendingCombatLoot ?? [];


    let text = '';
    if (result === 'victory') {
      this.engine.effects.dispatch(loot.map((l) => ({ type: 'addItem', itemId: l.itemId, count: l.count }) as Effect));
      text = card ? `${card.choices.find((c) => c.effects.startEncounter)?.effects.resultText ?? ''}你成功击倒了它，周围的灰雾散去了一圈。` : '你击败了敌人，四周暂时安静了下来。';
    } else if (result === 'retreat') {
      text = '你抓住空隙脱离了战斗，贴着墙根绕到了另一边。';
    } else {
      text = '你受了不轻的伤，拼尽全力挣脱出来退到了安全的角落，好半天才缓过劲。';
    }

    if (card) {
      // done 在 finalize 中处理；先把 pendingCombat 置 false 让 done 正常 +1
      this.engine.store.mutate((st2) => {
        if (st2.exploreDeckV2) st2.exploreDeckV2.pendingCombat = false;
      });
      this.finalizeCardResult(card, text, result === 'victory' ? loot : [], 12, null, null, []);
    }
  }

  /** 提前撤离单卡区域 */
  retreat(): { ok: boolean } {
    const st = this.state;
    if (!st) return { ok: false };
    if (this.engine.store.getState().combat) return { ok: false };
    const s = this.engine.store.getState();
    const timeCost = st.tainted ? (hasTrait(s, 'route_savvy') ? 4 : 10) : 5;
    this.engine.effects.dispatch([{ type: 'advanceTime', minutes: timeCost }]);
    const mode = st.mode;
    const regionId = st.regionId;
    this.leaveRegion();
    this.engine.bus.emit('EXPLORE_RETREAT', { regionId });
    if (mode === 'foothold') return { ok: true };

    let returnNode = 'dorm_hall';
    if (regionId === 'drain_stone_room' || st.mode === 'region' && regionMetaById(regionId)?.id === 'drain_stone_room') {
      returnNode = 'exile_drain_room';
    } else if (st.mode === 'evac') {
      returnNode = 'dorm_hall';
    }
    if (this.engine.reg.nodes.has(returnNode) && s.locationId !== returnNode) {
      this.engine.effects.dispatch([{ type: 'gotoNode', nodeId: returnNode }]);
    }
    return { ok: true };
  }
}

/** 解锁检查（供 UI 与便携式轻构筑共用） */
export function spellUnlockedFor(s: GameState, spellId: string): boolean {
  const def = ARCHETYPE_SPELLS.find((d) => d.id === spellId);
  return def ? isSpellUnlocked(s, def) : false;
}
