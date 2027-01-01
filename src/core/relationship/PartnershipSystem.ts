import type { GameState } from '../types';
import type { ContentRegistry } from '../Registry';
import { isNpcPermanentlyRemoved } from '../npc/state';
import { getAttitudeConfig, setNpcAttitude, unlockNpcCapRuntime } from './AttitudeSystem';

export interface PartnershipState {
  partners: Record<string, { since: number; exposed: boolean }>;
  /** 背叛导致的恋爱路线关闭独立于普通态度，不会阻止主线协作。 */
  betrayed: string[];
  cooldownUntil: number;
  scandals: number;
}

export const SCANDAL_COOLDOWN_MINUTES = 7 * 1440;

export function canBeginPartnership(s: GameState, reg: ContentRegistry | undefined, npcId: string): boolean {
  const def = reg?.npcs.tryGet(npcId);
  const npc = s.npcs[npcId];
  const bonds = s.partnerships;
  return !!def?.romanceable && !!npc?.met && npc.status === 'normal'
    && !isNpcPermanentlyRemoved(s, npcId)
    && !bonds?.partners[npcId] && !bonds?.betrayed.includes(npcId)
    && (bonds?.cooldownUntil ?? 0) <= s.time
    && !Object.values(bonds?.partners ?? {}).some(p => p.exposed);
}

export function beginPartnership(s: GameState, reg: ContentRegistry, npcId: string): boolean {
  if (!canBeginPartnership(s, reg, npcId)) return false;
  const bonds = s.partnerships ??= { partners: {}, betrayed: [], cooldownUntil: 0, scandals: 0 };
  bonds.partners[npcId] = { since: s.time, exposed: false };
  unlockNpcCapRuntime(s.npcs[npcId], 'cap_friend_60', getAttitudeConfig(npcId));
  return true;
}

/** 公开任意一段关系时核对全部承诺；一次败露只结算一次。 */
export function exposePartnership(s: GameState, npcId: string): string[] {
  const bonds = s.partnerships;
  if (!bonds?.partners[npcId]) return [];
  bonds.partners[npcId].exposed = true;
  const involved = Object.keys(bonds.partners);
  if (involved.length < 2) return [];
  for (const id of involved) {
    const npc = s.npcs[id];
    if (npc) setNpcAttitude(npc, 0, getAttitudeConfig(id));
    if (!bonds.betrayed.includes(id)) bonds.betrayed.push(id);
  }
  bonds.partners = {};
  bonds.cooldownUntil = s.time + SCANDAL_COOLDOWN_MINUTES;
  bonds.scandals++;
  return involved;
}
