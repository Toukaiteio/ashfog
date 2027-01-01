import type { GameState } from '../types';
import { canonicalSpellId, knowsSpell } from './config';

export const SPELL_MASTERY_MAX = 100;
export const SPELL_MASTERY_PER_USE = 0.5;

/** 旧档未记录时，入学前已经会的微光冲击保持 60，其余法术从 0 开始。 */
export function spellMastery(s: GameState, spellId: string): number {
  const id = canonicalSpellId(spellId);
  if (!knowsSpell(s, id)) return 0;
  const value = s.spellMastery?.[id];
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(SPELL_MASTERY_MAX, value)) : id === 'micro_bolt' ? 60 : 0;
}

/** 成功使用才记一次；不改变施法成功率，也不作为剧情前置。 */
export function practiceSpell(s: GameState, spellId: string): void {
  const id = canonicalSpellId(spellId);
  if (!knowsSpell(s, id)) return;
  (s.spellMastery ??= {})[id] = Math.min(SPELL_MASTERY_MAX, spellMastery(s, id) + SPELL_MASTERY_PER_USE);
}

export function spellMasteryDiscount(s: GameState, spellId?: string): number {
  return spellId ? Math.floor(spellMastery(s, spellId) / 20) * 0.02 : 0;
}
