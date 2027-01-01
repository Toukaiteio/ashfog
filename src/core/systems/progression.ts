import { corruptionSymptoms } from '../corruptionRules';
import type { GameState } from '../types';
import { roundTo } from '../numeric';
import { getPartyManaCostMultiplier } from '../party';
import { spellMasteryDiscount } from './spellMastery';

export const ATTRIBUTES = ['body', 'magic', 'focus', 'dexterity'] as const;
export type AttributeId = typeof ATTRIBUTES[number];
export const ATTRIBUTE_MAX = 8;
const MAX_LEVEL = ATTRIBUTE_MAX * ATTRIBUTES.length + 1;

function count(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0;
}

export function attribute(state: GameState, id: AttributeId): number {
  return Math.min(ATTRIBUTE_MAX, count(state.player.flags[`rpg_${id}`]));
}

function threshold(level: number): number {
  return level >= MAX_LEVEL ? 0 : 20 + (level - 1) * 10;
}

/** 旧档不需要迁移；渲染和预览不会写入默认值。 */
export function readProgression(state: GameState) {
  const flags = state.player.flags;
  const level = Math.min(MAX_LEVEL, count(flags.rpg_level) || 1);
  return {
    level,
    experience: count(flags.rpg_exp),
    required: threshold(level),
    points: count(flags.rpg_points),
  };
}

/** 在调用者的同一次 store.mutate 中发放，跨级时保留余量。 */
export function awardExperience(state: GameState, amount: number): void {
  if (!Number.isFinite(amount) || amount < 1) return;
  let { level, experience, points } = readProgression(state);
  if (level === MAX_LEVEL) return;
  experience += Math.floor(amount);
  while (level < MAX_LEVEL && experience >= threshold(level)) {
    experience -= threshold(level);
    level++;
    points++;
  }
  const flags = state.player.flags;
  flags.rpg_level = level;
  flags.rpg_exp = level === MAX_LEVEL ? 0 : experience;
  flags.rpg_points = points;
}

export function spendPoint(state: GameState, id: string): boolean {
  const key = ATTRIBUTES.find((attr) => attr === id);
  if (!key) return false;
  const value = attribute(state, key);
  const { points } = readProgression(state);
  if (!points || value >= ATTRIBUTE_MAX) return false;
  state.player.flags.rpg_points = points - 1;
  state.player.flags[`rpg_${key}`] = value + 1;
  // 每个见过的敌种每点获得一条解析线索；未见过的在首次交手时补齐。
  if (key === 'focus') {
    for (const entry of Object.values(state.enemyAnalysis)) {
      if (entry.encounters > 0) entry.clueCount++;
    }
  }
  return true;
}

export function spellPower(state: GameState): number {
  return 2 * attribute(state, 'magic');
}

export function manaRegenBonus(state: GameState): number {
  return attribute(state, 'magic') / 10;
}

export function dexterityDiscount(state: GameState): number {
  return attribute(state, 'dexterity') * 5;
}

export function dexterityMinutes(state: GameState, minutes: number): number {
  if (minutes <= 0) return 0;
  return Math.max(1, Math.round(minutes * (100 - dexterityDiscount(state)) / 100 * corruptionSymptoms(state).effortMultiplier));
}

/** 传给 modifyStat 的扣魔基数。队伍倍率由 EffectDispatcher 负责且只乘一次。 */
export function spellMpCost(state: GameState, base: number, spellId?: string): number {
  if (base <= 0) return 0;
  const trait = state.playerTraits?.includes('mana_focus') || state.player.flags.trait_mana_focus;
  return roundTo(Math.max(2, base - (trait ? 2 : 0) - attribute(state, 'focus')) * (1 - spellMasteryDiscount(state, spellId)) * corruptionSymptoms(state).effortMultiplier, 4);
}

/** 预览和施法门槛使用实际净消耗，不把它再次传给 modifyStat。 */
export function payableSpellMp(state: GameState, base: number, spellId?: string): number {
  return roundTo(spellMpCost(state, base, spellId) * getPartyManaCostMultiplier(state), 4);
}
