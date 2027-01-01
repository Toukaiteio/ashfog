import type { GameState } from '../types';
import type { TraitId } from './config';

export function hasTrait(state: GameState, trait: TraitId): boolean {
  return Boolean(state.playerTraits?.includes(trait) || state.player.flags[`trait_${trait}`]);
}

export function grantPlayerTrait(state: GameState, trait: TraitId): void {
  if (!state.playerTraits) state.playerTraits = [];
  if (!state.playerTraits.includes(trait)) state.playerTraits.push(trait);
  state.player.flags[`trait_${trait}`] = true;
}
