import type { GameState } from './types';

/** 约 120 天的一学期生活预算，含来程车票。所有货币以整数克朗结算。 */
export const STARTING_KRONER = 2100;
export const TRAIN_FARE = 120;

export function createWallet(): NonNullable<GameState['wallet']> {
  return { balance: STARTING_KRONER, revealed: false };
}

export function ensureWallet(s: GameState): NonNullable<GameState['wallet']> {
  return s.wallet ??= createWallet();
}

export function storyTextEffectId(nodeId: string, cueId: string): string {
  return `story-text:${nodeId}:${cueId}`;
}
