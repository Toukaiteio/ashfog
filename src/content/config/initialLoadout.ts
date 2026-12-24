import type { StatDef } from '../../core/types';

/**
 * 初始行囊配置（独立于属性表，方便后续按出身/难度派生多份配置）。
 */
export const INITIAL_LOADOUT: Record<string, number> = {
  ember_stone: 1,
  rations: 2,
  moss_water: 1,
};

export type { StatDef };
