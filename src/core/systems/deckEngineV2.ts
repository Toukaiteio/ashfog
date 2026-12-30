import type { Effect } from '../types';
import type { GameState } from '../types';
import type { GameEngine } from '../GameEngine';
import type { ExploreCardDefV2, ExploreChoiceDef, RegionDayModifier, TraitId } from './config';
import { ARCHETYPE_SPELLS, EXPLORE_REGION_IDS, LORE_FRAGMENT_SETS, isSpellUnlocked, regionMetaById } from './config';
import { EXPLORE_CARDS_V2 } from './cardsSeed';
import { grantLoreFragment, recordEnemyClue } from './npcEco';
import { spellMpCost } from './progression';
import { getEffectiveCorruptionForPenalty } from '../equipment';
import { applyExploreRoundStartBuffs } from '../party';

interface RegionActionStart {
  choiceId: string;
  time: number;
  exploration: number;
  stats: Record<string, number>;
  inventory: Record<string, number>;
}

export interface RegionActionResult {
  choiceId: string;
  minutes: number;
  explorationBefore: number;
  explorationAfter: number;
  statChanges: Record<string, number>;
  itemChanges: Record<string, number>;
}

// 只记录玩家可见的属性，避免把隐藏属性或自动重算的负重当作行动奖惩。
function regionStats(s: GameState): Record<string, number> {
  const { hp, aether, corruption, hunger, thirst, nutrition } = s.stats;
  return { hp, aether, corruption, hunger, thirst, nutrition, outerwear: s.equipment.outerwear?.durability ?? 0 };
}

function changedValues(before: Record<string, number>, after: Record<string, number>): Record<string, number> {
  const changes: Record<string, number> = {};
  for (const id of new Set([...Object.keys(after), ...Object.keys(before)])) {
    const delta = Number(((after[id] ?? 0) - (before[id] ?? 0)).toFixed(4));
    if (delta !== 0) changes[id] = delta;
  }
  return changes;
}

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
  /** 仅区域探索使用。遭遇战跨越多条指令，结算前保留选择时的数值。 */
  actionStart?: RegionActionStart;
  actionResult?: RegionActionResult;
  /** 只预览实际队首。换事件清除预览，免费机会和近路则按趟保存。 */
  ahead?: { cardId: string; source: 'warning' | 'scout'; cost: number };
  warningUsed?: boolean;
  mistGuideUsed?: boolean;
  shortcutUsed?: boolean;
  /** 本趟区域探索已完成的节点 ID 顺序（用于区域地图显示已探索状态） */
  visitedCards?: string[];
  /** 本趟区域探索已揭示真实名称的节点 ID（其余保持「未知区域」） */
  revealedCards?: string[];
  /** 本趟区域探索地图固定的节点槽位顺序，避免点击移动时节点位置抖动 */
  mapNodeIds?: string[];
  /** 地图界面最近一次调查/休整的简短状态提示 */
  mapLastNote?: string | null;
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

const SHORT_STAVES = ['wooden_stick', 'reinforced_stick', 'glimmer_staff'];

/** 选项是否满足条件 */
export function choiceAllowedV2(s: GameState, choice: ExploreChoiceDef): boolean {
  const cond = choice.condition;
  if (!cond) return true;
  if (cond.itemId === 'wooden_stick') {
    // 工具可直接用手中的短杖，消耗材料仍需逐件检查背包。
    if (!SHORT_STAVES.some((id) => (s.inventory[id] ?? 0) > 0 || s.equipment.hand?.itemId === id)) return false;
  } else if (cond.itemId && (s.inventory[cond.itemId] ?? 0) + (s.questItems?.[cond.itemId] ?? 0) <= 0) return false;
  if (cond.equipSlotItemId) {
    const eq = s.equipment?.[cond.equipSlotItemId.slot as keyof typeof s.equipment];
    const required = cond.equipSlotItemId.itemId;
    if (eq?.itemId !== required && !(required === 'wooden_stick' && eq && SHORT_STAVES.includes(eq.itemId))) return false;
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

const RETIRED_COLD_CARD_ID = 'common_chill_leak';

const LINA_EVENT_CARD_IDS = new Set([
  'os_lina_supply_run',
  'sh_lina_parcel_check',
  'tc_lina_retreat_signal',
  'wr_lina_laundry',
  'sr_lina_notes',
]);

function isLinaCaringAilin(s: GameState): boolean {
  return s.player.flags.lina_ailin_stage === 'completed' && s.npcs.ailin?.status === 'coma';
}

/** 判断卡片自身门槛是否允许进入候选（权重条件与硬条件分开处理） */
function cardHardConditionMet(s: GameState, card: ExploreCardDefV2): boolean {
  if (card.id === RETIRED_COLD_CARD_ID) return false;
  if (card.onceFlag && s.player.flags[card.onceFlag]) return false;
  if (card.harvestKey && Number(s.player.flags[card.harvestKey] ?? 0) > currentDay(s)) return false;
  if (card.id === 'cd_lina_passing_care') {
    if (s.npcs.lina?.permanentlyRemoved || !isLinaCaringAilin(s)) return false;
  } else if (LINA_EVENT_CARD_IDS.has(card.id)) {
    if (s.npcs.lina?.permanentlyRemoved || isLinaCaringAilin(s)) return false;
  }
  const cond = card.condition;
  if (!cond) return true;
  if (cond.requiresFlag && !s.player.flags[cond.requiresFlag]) return false;
  if (cond.notFlag && s.player.flags[cond.notFlag]) return false;
  if (cond.requiresNoahAwake && !isNoahAwake(s)) return false;
  if (cond.requiresNoahComa !== undefined) {
    if (cond.requiresNoahComa && !isNoahComaPresent(s)) return false;
    if (!cond.requiresNoahComa && isNoahComaPresent(s)) return false;
  }
  return true;
}

function cardWeight(s: GameState, card: ExploreCardDefV2, modifier: RegionDayModifier, corruptionOverride?: number): number {
  let w = card.weight;
  const corruption = corruptionOverride ?? (s.stats.corruption ?? 0);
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
  if (cond?.minPollution !== undefined && corruption < cond.minPollution) return 0;
  if (card.minTimePhase && timePhase(s.time) !== card.minTimePhase) {
    // 夜晚限定卡白天也能出现但权重极低；反之白天卡夜晚权重略降
    if (timePhase(s.time) === 'night' && card.minTimePhase === 'night') return 0;
    w *= 0.35;
  }
  if (card.kind === 'encounter' && modifier === 'high_threat') w = Math.round(w * 1.7);
  if (card.kind === 'event' && modifier === 'rich_loot') w = Math.round(w * 1.5);
  if (modifier === 'dense_fog') {
    if (card.kind === 'anomaly') w *= 0.6;
    if (card.tags.includes('线索') || card.choices.some((c) => c.effects.fragmentId)) w *= 2;
  }
  if (card.tags.includes('线索') && modifier === 'rare_trace') w = Math.round(w * 2);
  return w;
}

function drawWeighted(ids: string[], s: GameState, modifier: RegionDayModifier, rng: () => number, exclude: Set<string>, corruptionOverride?: number): string | null {
  const pool = ids.filter((id) => {
    if (exclude.has(id)) return false;
    const c = cardById(id);
    return c ? cardHardConditionMet(s, c) : false;
  });
  if (pool.length === 0) return null;
  const weights = pool.map((id) => cardWeight(s, cardById(id)!, modifier, corruptionOverride));
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) return null;
  let roll = rng() * total;
  for (let i = 0; i < pool.length; i++) {
    roll -= weights[i];
    if (roll < 0) return pool[i];
  }
  return null;
}

/** 组装单趟 6~7 张卡堆：隐藏线索(1~2) + 地区专属(3~4) + 通用(2) + 尾卡(1) */
export function buildDeckV2(regionId: string, s: GameState, rng: () => number, modifier: RegionDayModifier, corruptionOverride?: number): ExploreDeckStateV2 {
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

  // 拿过油纸包里的残页后，回外围就能照着线索找到门廊。
  if (regionId === 'dorm_outskirts' && s.loreFragments.includes('frag_patrol_1') && !s.loreFragments.includes('frag_patrol_2')) {
    deck.push('os_porch_note');
    exclude.add('os_porch_note');
  }
  const poolIds = regionCandidates.map((c) => c.id);
  while (deck.length < regionCount) {
    const id = drawWeighted(poolIds, s, modifier, rng, exclude, corruptionOverride);
    if (!id) break;
    deck.push(id);
    exclude.add(id);
    const harvestKey = cardById(id)?.harvestKey;
    if (harvestKey) {
      for (const other of regionCandidates) {
        if (other.harvestKey === harvestKey) exclude.add(other.id);
      }
    }
  }

  // 3. 耳鸣和其他异常一样参加抽取，不再占用必出槽位。
  const commonCards = EXPLORE_CARDS_V2.filter((c) => c.pool === 'common' && c.id !== RETIRED_COLD_CARD_ID).map((c) => c.id);
  while (deck.length < regionCount + 2) {
    const id = drawWeighted(commonCards, s, modifier, rng, exclude, corruptionOverride);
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
    visitedCards: [],
    revealedCards: finalDeck.slice(0, Math.min(2, finalDeck.length)),
    mapNodeIds: [...finalDeck],
    mapLastNote: null,
    pendingGotoNodeId: null,
    pendingCombat: false,
    pendingCombatLoot: [],
    tainted: false,
    injected: [],
  };
}

/** 组装驻地突发小牌组（1~3 张） */
export function buildFootholdDeck(s: GameState, rng: () => number, corruptionOverride?: number): ExploreDeckStateV2 {
  const pool = EXPLORE_CARDS_V2.filter((c) => c.pool === 'foothold' && cardHardConditionMet(s, c)).map((c) => c.id);
  const picked: string[] = [];
  const exclude = new Set<string>();
  const dark = s.vigilLight === 'dark';
  const count = dark ? 3 : s.vigilLight === 'dim' ? 2 : 1;
  for (let i = 0; i < count && i < pool.length; i++) {
    const id = drawWeighted(pool, s, 'normal', rng, exclude, corruptionOverride);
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
  const valid = cardIds.filter((id) => id !== RETIRED_COLD_CARD_ID && Boolean(cardById(id)));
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
  return spellMpCost(s, baseMp);
}

/** 与行动结算共用耗时，遭遇战没有固定的探索耗时。 */
export function explorationMinutes(s: GameState, choice: ExploreChoiceDef): number {
  if (choice.effects.startEncounter) return 0;
  const base = choice.effects.timeMins ?? 0;
  return base >= 8 && equippedArchetypes(s).passive === 'field_salvage'
    ? Math.max(3, Math.round(base * 0.8))
    : Math.round(base);
}

function ordinaryHazard(card: ExploreCardDefV2): boolean {
  return (card.pool === 'region' || card.pool === 'common') && !card.onceFlag && !card.isTail &&
    (card.kind === 'encounter' || card.kind === 'anomaly') &&
    !card.choices.some((c) => c.effects.gotoNodeId || c.effects.advanceEvacStage);
}

const SHORTCUT_ID = 'take_shortcut';

function shortcutChoice(regionId: string): ExploreChoiceDef {
  const patrol = regionId === 'dorm_outskirts';
  return {
    id: SHORTCUT_ID,
    label: patrol ? '走夜巡近路绕开这里' : '沿熟悉的近路绕行',
    previewTags: [{ label: '本趟一次', tone: 'good' }, { label: '放弃此处收益', tone: 'neutral' }],
    effects: {
      resultText: patrol ? '沿墙根认出夜巡留下的路标，你从侧门的小路绕了过去。' : '你沿着记熟的小路绕过了这一段。',
      timeMins: 3,
      progressGain: 0,
    },
  };
}

export type RouteOutlook =
  | { kind: 'offer'; cost: number; affordable: boolean }
  | { kind: 'warning' | 'scout'; hint: 'encounter' | 'anomaly' | 'clue' | 'supplies' | 'quiet'; cost: number }
  | { kind: 'unknown' };

/** 撤离阶段对应的下一张连续剧情卡 */
export function storyCardForEvacStep(step: number): string | null {
  switch (step) {
    case 4: return 'evac_run_2_light';
    case 5: return 'evac_run_3_split';
    case 6: return 'evac_run_4_lost';
    default: return null;
  }
}

/** 保留旧版卡组的独立初始化和存档结算；日常地图、睡眠与换日不依赖它。 */
export class ExploreDeckEngineV2 {
  constructor(private readonly engine: GameEngine) {}

  get state(): ExploreDeckStateV2 | null {
    return this.engine.store.getState().exploreDeckV2 ?? null;
  }

  currentCard(): ExploreCardDefV2 | null {
    const st = this.state;
    if (!st?.currentCardId) return null;
    const card = cardById(st.currentCardId);
    if (!card) return null;
    if (st.mode !== 'region' || !ordinaryHazard(card)) return card;
    const exploration = this.engine.store.getState().regionIntel[st.regionId]?.exploration ?? 0;
    const usedHere = st.actionResult?.choiceId === SHORTCUT_ID;
    if (!usedHere && (st.shortcutUsed || exploration < 100 || st.resultText)) return card;
    return { ...card, choices: [...card.choices, shortcutChoice(st.regionId)] };
  }

  /** 展示和施法只看已排好的下一处，不再抽取，也不把隐藏内容传给界面。 */
  routeOutlook(): RouteOutlook | null {
    const s = this.engine.store.getState();
    const st = s.exploreDeckV2;
    if (st?.mode !== 'region' || !st.resultText || st.pendingGotoNodeId || st.pendingCombat || s.combat || !st.queue.length) return null;
    const next = cardById(st.queue[0]);
    if (!next || next.pool === 'hidden' || next.pool === 'story' || next.kind === 'landmark' || next.onceFlag) {
      return { kind: 'unknown' };
    }
    if (st.ahead?.cardId === next.id) {
      const choices = next.choices.filter((c) => choiceAllowedV2(s, c));
      const hint = next.kind === 'encounter' || next.kind === 'anomaly' ? next.kind
        : choices.some((c) => c.effects.fragmentId || c.effects.clueEnemyId) ? 'clue'
        : choices.some((c) => c.effects.loot?.length) ? 'supplies' : 'quiet';
      return { kind: st.ahead.source, hint, cost: st.ahead.cost };
    }
    if (!s.learnedSpells.includes('glimmer_scout')) return null;
    const outdoorNight = regionMetaById(st.regionId)?.indoor === false && timePhase(s.time) === 'night';
    const free = !st.mistGuideUsed && (outdoorNight || st.dayModifier === 'dense_fog');
    const cost = free ? 0 : effectiveSpellMpCost(s, 6);
    return { kind: 'offer', cost, affordable: (s.stats.aether ?? 0) >= cost };
  }

  scout(): boolean {
    const st = this.state;
    const offer = this.routeOutlook();
    if (!st || offer?.kind !== 'offer' || !offer.affordable) return false;
    this.engine.store.mutate((s) => {
      const deck = s.exploreDeckV2!;
      deck.ahead = { cardId: deck.queue[0], source: 'scout', cost: offer.cost };
      if (offer.cost === 0) deck.mistGuideUsed = true;
    });
    if (offer.cost > 0) this.engine.effects.dispatch([{ type: 'modifyStat', target: 'aether', delta: -offer.cost }]);
    this.engine.store.mutate((s) => {
      const deck = s.exploreDeckV2;
      if (!deck) return;
      const revealed = new Set(deck.revealedCards ?? []);
      revealed.add(deck.queue[0]);
      deck.revealedCards = [...revealed];
      deck.mapLastNote = '微光探路：已探明相邻区域动向。';
    });
    this.engine.bus.emit('MAGIC_CAST', {});
    return true;
  }

  /** 在区域探索地图上移动到相邻（或任意可达）的未完成节点，保持节点槽位稳定。 */
  moveToMapNode(cardId: string): boolean {
    const st = this.state;
    if (!st || st.mode !== 'region' || st.resultText || st.pendingCombat || st.actionStart) return false;
    if (this.engine.store.getState().combat) return false;
    if (cardId === st.currentCardId) return true;
    const queueIdx = st.queue.indexOf(cardId);
    if (queueIdx < 0) return false;
    const prevCurrent = st.currentCardId;
    const moveMins = hasTrait(this.engine.store.getState(), 'route_savvy') ? 3 : 4;
    this.engine.store.mutate((s) => {
      const d = s.exploreDeckV2;
      if (!d) return;
      const nextQueue = d.queue.filter((id) => id !== cardId);
      if (prevCurrent && !nextQueue.includes(prevCurrent)) nextQueue.splice(Math.min(queueIdx, nextQueue.length), 0, prevCurrent);
      d.queue = nextQueue;
      d.currentCardId = cardId;
      const rev = new Set(d.revealedCards ?? []);
      rev.add(cardId);
      d.revealedCards = [...rev];
      delete d.ahead;
      const title = cardById(cardId)?.title ?? '该区域';
      d.mapLastNote = `已移动至「${title}」（+${moveMins} 分钟）。`;
    });
    this.engine.effects.dispatch([{ type: 'advanceTime', minutes: moveMins }]);
    this.engine.bus.emit('EXPLORE_CARD_ADVANCED', {});
    return true;
  }

  /** 区域地图「调查」：若可用微光探路则直接施法，否则耗时观察并揭示一处未知节点。 */
  investigateMap(): { ok: boolean; note: string } {
    const st = this.state;
    if (!st || st.mode !== 'region' || st.resultText || st.pendingCombat || st.actionStart) {
      return { ok: false, note: '' };
    }
    if (this.engine.store.getState().combat) return { ok: false, note: '' };

    const revealed = new Set(st.revealedCards ?? []);
    if (st.currentCardId) revealed.add(st.currentCardId);
    const ordered = st.mapNodeIds && st.mapNodeIds.length > 0 ? st.mapNodeIds : [st.currentCardId ?? '', ...st.queue].filter(Boolean);
    const nextUnknown = ordered.find((id) => id && st.queue.includes(id) && !revealed.has(id));
    if (nextUnknown) {
      this.engine.effects.dispatch([{ type: 'advanceTime', minutes: 6 }]);
      const card = cardById(nextUnknown);
      const kindHint = card?.kind === 'encounter' ? '（可能遇敌）' : card?.kind === 'landmark' ? '（关键地点）' : '';
      const note = `调查完成：发现「${card?.title ?? nextUnknown}」${kindHint}。`;
      this.engine.store.mutate((s) => {
        const d = s.exploreDeckV2;
        if (!d) return;
        const set = new Set(d.revealedCards ?? []);
        set.add(nextUnknown);
        d.revealedCards = [...set];
        d.mapLastNote = note;
      });
      this.engine.bus.emit('EXPLORE_CARD_ADVANCED', {});
      return { ok: true, note };
    }

    const cur = this.currentCard();
    const note = cur
      ? `周围已大致探明。当前位置「${cur.title}」可点击「搜索」继续。`
      : '附近已经没有未探明的节点了。';
    this.engine.store.mutate((s) => {
      if (s.exploreDeckV2) s.exploreDeckV2.mapLastNote = note;
    });
    this.engine.bus.emit('EXPLORE_CARD_ADVANCED', {});
    return { ok: true, note };
  }

  /** 区域地图「休整」：原地小憩 15 分钟，略微恢复状态（室外浓雾/入夜会轻微增加污染）。 */
  restOnMap(): { ok: boolean; note: string } {
    const st = this.state;
    if (!st || st.mode !== 'region' || st.resultText || st.pendingCombat || st.actionStart) {
      return { ok: false, note: '' };
    }
    const s = this.engine.store.getState();
    if (s.combat) return { ok: false, note: '' };
    const meta = regionMetaById(st.regionId);
    const risky = meta?.indoor === false && (timePhase(s.time) === 'night' || st.dayModifier === 'dense_fog');
    const fx: Effect[] = [
      { type: 'advanceTime', minutes: 15 },
      { type: 'modifyStat', target: 'hp', delta: 3 },
      { type: 'modifyStat', target: 'aether', delta: 4 },
    ];
    if (risky) fx.push({ type: 'modifyStat', target: 'corruption', delta: 2 });
    const note = risky
      ? '原地休整了 15 分钟，生命 +3、魔力 +4，灰雾侵蚀 +2。'
      : '原地休整了 15 分钟，生命 +3、魔力 +4。';
    this.engine.effects.dispatch(fx);
    this.engine.store.mutate((st2) => {
      if (st2.exploreDeckV2) st2.exploreDeckV2.mapLastNote = note;
    });
    this.engine.bus.emit('EXPLORE_CARD_ADVANCED', {});
    return { ok: true, note };
  }

  retreatMinutes(): number {
    if (!this.state?.tainted) return 5;
    return hasTrait(this.engine.store.getState(), 'route_savvy') ? 4 : 10;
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
    if (regionId === 'rooftop' && (this.engine.store.getState().inventory.dorm_spare_key ?? 0) + (this.engine.store.getState().questItems?.dorm_spare_key ?? 0) <= 0) return;
    if (regionId === 'corridor_dorm' && (this.engine.store.getState().inventory.dorm_spare_key ?? 0) + (this.engine.store.getState().questItems?.dorm_spare_key ?? 0) > 0) {
      this.engine.store.mutate((st) => { st.player.flags.can_unlock_307 = true; });
    }
    const s = this.engine.store.getState();
    // 若当前已在该区域的卡堆且尚未完成则保持现场（保存再进入由 state 恢复）
    if (s.exploreDeckV2 && s.exploreDeckV2.mode === 'region' && s.exploreDeckV2.regionId === regionId) return;
    const modifier = s.npcDynamic.hallScoutingByRegion?.[regionId] ?? 'normal';
    const deck = buildDeckV2(regionId, s, () => this.engine.rng.next(), modifier, getEffectiveCorruptionForPenalty(this.engine.reg, s));
    this.engine.store.mutate((st) => {
      st.exploreDeckV2 = deck;
      st.exploreRunCount = (st.exploreRunCount ?? 0) + 1;
    });
    applyExploreRoundStartBuffs(this.engine.store.getState(), this.engine.rng, (fx) => this.engine.effects.dispatch(fx));
    this.engine.bus.emit('EXPLORE_CARD_ADVANCED', {});
  }

  /** 兼容旧版显式调用；守夜和睡醒均不会自动发牌。 */
  openFootholdDeck(): boolean {
    const s = this.engine.store.getState();
    if (s.combat) return false;
    const deck = buildFootholdDeck(s, () => this.engine.rng.next(), getEffectiveCorruptionForPenalty(this.engine.reg, s));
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

    if (st.mode === 'region') {
      // Store 返回的是实时对象，必须在时间推进、被动和战斗生效前拷贝数值。
      const start: RegionActionStart = {
        choiceId,
        time: s.time,
        exploration: s.regionIntel[st.regionId]?.exploration ?? 0,
        stats: regionStats(s),
        inventory: { ...s.inventory },
      };
      this.engine.store.mutate((state) => { state.exploreDeckV2!.actionStart = start; });
    }

    const fx = choice.effects;
    const passiveEff = equippedArchetypes(s).passive;
    // 只减轻普通探索的正向雾蚀；剧情、净化及装备加成仍走原结算。
    const effectiveFx = {
      ...fx,
      timeMins: explorationMinutes(s, choice),
      pollution: st.mode === 'region' && fx.pollution && fx.pollution > 0 ? fx.pollution * 0.5 : fx.pollution,
    };
    const effects = choiceEffectsToEffectList({ ...choice, effects: effectiveFx }, s);
    if (passiveEff === 'field_salvage' && fx.loot && fx.loot.length > 0 && this.engine.rng.next() < 0.45) {
      const bonusItem = this.engine.rng.next() < 0.5 ? 'mat_metal' : 'mat_dust';
      effects.push({ type: 'addItem', itemId: bonusItem, count: 1 });
    }

    // 静默步降低噪音塞牌概率
    let injectIds = (fx.injectCardIds ?? []).filter((id) => id !== RETIRED_COLD_CARD_ID);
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
      this.applyPostEffects(card, fx, injectIds, false);
      this.engine.combat.start(fx.startEncounter.enemyId, 0, {
        distance: fx.startEncounter.startDistance,
        poisePenalty: fx.startEncounter.enemyPoisePenalty,
      });
      this.engine.bus.emit('EXPLORE_CARD_RESOLVED', { cardId: card.id, choiceId });
      return true;
    }

    this.engine.effects.dispatch(effects);
    this.applyPostEffects(card, fx, injectIds, true);
    return true;
  }

  private applyPostEffects(card: ExploreCardDefV2, fx: ExploreChoiceDef['effects'], injectIds: string[], finalizeResult: boolean): void {
    const engine = this.engine;
    const st = this.state;
    const notes: string[] = [];
    let nextQueueOverride: string[] | null = null;
    if (st?.mode === 'region') {
      const key = card.harvestKey;
      if (key && fx.regrowDays) {
        const readyDay = currentDay(engine.store.getState()) + fx.regrowDays;
        engine.effects.dispatch([{ type: 'setFlag', key, value: readyDay }]);
        notes.push(engine.reg.t('explore.deck.regrow', { day: readyDay }));
      }
      const followUp = fx.followUpCardId ? cardById(fx.followUpCardId) : undefined;
      if (followUp && followUp.id !== card.id && followUp.regionIds?.includes(st.regionId) && cardHardConditionMet(engine.store.getState(), followUp)) {
        nextQueueOverride = [followUp.id];
      }
    }

    if (fx.noahCorruption) engine.simulation.modifyNoahCorruption(fx.noahCorruption);
    if (fx.fragmentId && !engine.store.getState().loreFragments.includes(fx.fragmentId)) {
      const fragmentId = fx.fragmentId;
      grantLoreFragment(engine, fragmentId);
      const set = LORE_FRAGMENT_SETS.find((entry) => entry.fragmentIds.includes(fragmentId));
      if (set?.setId === 'set_night_patrol' && st?.mode === 'region') {
        const flags = engine.store.getState().player.flags;
        if (flags[`lore_${set.setId}_ready`]) {
          notes.push(engine.reg.t('explore.deck.patrol_complete'));
          if (st.regionId === set.targetRegionId && !flags[`${set.unlockCardId}_done`]) {
            nextQueueOverride = [set.unlockCardId, ...(nextQueueOverride ?? [])];
          }
        } else {
          notes.push(engine.reg.t(fragmentId === 'frag_patrol_1' ? 'explore.deck.patrol_porch' : 'explore.deck.patrol_wall'));
        }
      }
    }
    if (fx.clueEnemyId || fx.startEncounter) {
      const target = fx.clueEnemyId ?? fx.startEncounter?.enemyId;
      if (target) recordEnemyClue(engine, target, fx.clueCount ?? 1);
    } else if (fx.clueCount && fx.clueEnemyId) {
      recordEnemyClue(engine, fx.clueEnemyId, fx.clueCount);
    }

    if (fx.grantTrait) this.grantPlayerTrait(fx.grantTrait);

    // 仅接续旧存档中已打开的撤离剧情，不从普通区域触发撤离。
    if (st?.mode === 'evac' && fx.advanceEvacStage) {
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
      this.finalizeCardResult(card, fx.resultText, fx.loot ?? [], fx.progressGain, nextQueueOverride, fx.gotoNodeId ?? null, injectIds, notes);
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
    notes: string[] = [],
  ): void {
    const engine = this.engine;
    const st = this.state;
    if (!st) return;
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
        if (curProg < 25 && nextProg >= 25) {
          notes.push(engine.reg.t('explore.deck.local_intel', { findings: meta.findings, risk: meta.risk }));
        }
        if (curProg < 50 && nextProg >= 50) {
          engine.effects.dispatch(meta.fiftySupply.map((i) => ({ type: 'addItem', itemId: i.itemId, count: i.count }) as Effect));
          itemsShown.push(...meta.fiftySupply.map((i) => i.itemId));
          notes.push(engine.reg.t('explore.deck.supply'));
        }
        if (curProg < 75 && nextProg >= 75) notes.push(engine.reg.t('explore.deck.warning_unlock'));
        if (curProg < 100 && nextProg >= 100) {
          if (meta.trait) this.grantPlayerTrait(meta.trait);
          notes.push(engine.reg.t(st.regionId === 'dorm_outskirts' ? 'explore.deck.patrol_unlock' : 'explore.deck.shortcut_unlock'));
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
      if (injectIds.length > 0) d.queue = this.spliceInject(d.queue, injectIds, d.injected);
      if (nextQueueOverride) {
        d.queue = [...nextQueueOverride, ...d.queue.filter((id) => !nextQueueOverride.includes(id))];
      }
      if (d.mode === 'region') {
        // 记录已完成的节点，供区域探索地图展示已走过路径。
        const visited = new Set(d.visitedCards ?? []);
        visited.add(card.id);
        d.visitedCards = [...visited];
        const revealed = new Set(d.revealedCards ?? []);
        revealed.add(card.id);
        d.revealedCards = [...revealed];
        // 同一块花坛只采一次，已排入队列但失效的事件也不能用来预览或领奖。
        d.queue = d.queue.filter((id) => {
          const queued = cardById(id);
          return queued && cardHardConditionMet(s, queued);
        });
        // 同步地图槽位：保留既有槽位顺序，并补入本趟新注入的节点。
        const ids = new Set(d.mapNodeIds ?? []);
        const nextMapIds = [...(d.mapNodeIds ?? [])];
        for (const id of [...visited, ...d.queue]) {
          if (!ids.has(id) && nextMapIds.length < 8) {
            ids.add(id);
            nextMapIds.push(id);
          }
        }
        d.mapNodeIds = nextMapIds;
        d.total = d.done + d.queue.length;
        if (d.actionStart?.choiceId === SHORTCUT_ID) d.shortcutUsed = true;
        delete d.ahead;
        const next = cardById(d.queue[0]);
        if (!gotoNodeId && next && ordinaryHazard(next) && !d.warningUsed && (s.regionIntel[d.regionId]?.exploration ?? 0) >= 75) {
          d.ahead = { cardId: next.id, source: 'warning', cost: 0 };
          d.warningUsed = true;
          const rSet = new Set(d.revealedCards ?? []);
          rSet.add(next.id);
          d.revealedCards = [...rSet];
        }
      }
      d.resultText = resultText;
      d.resultItems = dedupItems;
      d.resultNotes = notes;
      const start = d.actionStart;
      if (d.mode === 'region' && start) {
        // 在被动掉落、堆叠上限、战斗与区域里程碑都已结算后取差值，不重复发放物品。
        d.actionResult = {
          choiceId: start.choiceId,
          minutes: s.time - start.time,
          explorationBefore: start.exploration,
          explorationAfter: s.regionIntel[d.regionId]?.exploration ?? 0,
          statChanges: changedValues(start.stats, regionStats(s)),
          itemChanges: changedValues(start.inventory, s.inventory),
        };
        delete d.actionStart;
      }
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
      delete d.actionResult;
      delete d.ahead;
      d.mapLastNote = null;
      if (next) {
        const rev = new Set(d.revealedCards ?? []);
        rev.add(next);
        d.revealedCards = [...rev];
      }
      d.pendingGotoNodeId = null;
      d.total = d.done + d.queue.length + (next ? 1 : 0);
    });

    if (gotoNode && this.engine.reg.nodes.has(gotoNode)) {
      if (st.mode === 'evac' && gotoNode === 'exile_drain_room') {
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

  /** 旧存档的撤离终点：保留原有结算，之后回到石室的普通地点操作。 */
  onEnterExile(): void {
    if (this.state?.mode !== 'evac') return;
    const exileEffects: Effect[] = [
      { type: 'setFlag', key: 'exile_started', value: true },
      { type: 'setFlag', key: 'evac_run_done', value: true },
    ];
    const curState = this.engine.store.getState();
    if ((curState.inventory.anchor_lamp ?? 0) + (curState.questItems?.anchor_lamp ?? 0) <= 0) {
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
      st.exploreDeckV2 = null;
    });
    const keys = ['expansion.evac.exile_start', 'expansion.evac.exile_anchor'];
    keys.forEach((k, i) => this.engine.appendLog(k, 'narrative', undefined, i === 0));
    this.engine.effects.dispatch([{ type: 'gotoNode', nodeId: 'exile_drain_room' }]);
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
    if (st.mode === 'region' && (st.pendingGotoNodeId || st.pendingCombat || st.actionStart)) return { ok: false };
    const timeCost = this.retreatMinutes();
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
