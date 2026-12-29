import type { GameState, ItemStack, PartyPocketContainerId } from './types';
import type { ContentRegistry } from './Registry';
import { isNpcPermanentlyRemoved } from './npc/state';
import { getActivePartyIds } from './party';
import {
  aggregateStacks,
  getEffectiveStorageSlots,
  storagePositionsFromSlots,
} from './itemStacks';

export const PARTY_POCKET_SLOTS = 2;
export const PARTY_POCKET_PREFIX = 'party:';

export interface PartyPocketEntry {
  npcId: string;
  stacks: ItemStack[];
}

export function partyPocketContainerId(npcId: string): PartyPocketContainerId {
  return `${PARTY_POCKET_PREFIX}${npcId}`;
}

export function isPartyPocketContainer(id: string): id is PartyPocketContainerId {
  return id.startsWith(PARTY_POCKET_PREFIX);
}

export function partyPocketNpcId(id: string): string | null {
  if (!isPartyPocketContainer(id)) return null;
  const npcId = id.slice(PARTY_POCKET_PREFIX.length);
  return npcId || null;
}

function cleanPocketStacks(list: unknown): ItemStack[] {
  if (!Array.isArray(list)) return [];
  const out: ItemStack[] = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const st = raw as Partial<ItemStack>;
    if (typeof st.itemId !== 'string' || !st.itemId) continue;
    const count = Number(st.count);
    if (!Number.isFinite(count) || count <= 0) continue;
    out.push({ itemId: st.itemId, count });
  }
  return out;
}

export function getPartyPocketStacks(state: GameState, npcId: string): ItemStack[] {
  return cleanPocketStacks(state.partyPockets?.[npcId]);
}

export function normalizePartyPockets(state: GameState): Record<string, ItemStack[]> {
  const out: Record<string, ItemStack[]> = {};
  for (const [npcId, stacks] of Object.entries(state.partyPockets ?? {})) {
    const cleaned = cleanPocketStacks(stacks);
    if (cleaned.length > 0) out[npcId] = cleaned;
  }
  return out;
}

export function getActivePartyPocketEntries(state: GameState): PartyPocketEntry[] {
  return getActivePartyIds(state).map((npcId) => ({
    npcId,
    stacks: getPartyPocketStacks(state, npcId),
  }));
}

/** 永久离场角色未能放入储物箱的余物：仍可取回，但不再允许存入 */
export function getLegacyPartyPocketEntries(state: GameState): PartyPocketEntry[] {
  const entries: PartyPocketEntry[] = [];
  for (const npcId of Object.keys(state.partyPockets ?? {})) {
    if (!isNpcPermanentlyRemoved(state, npcId)) continue;
    const stacks = getPartyPocketStacks(state, npcId);
    if (stacks.length > 0) entries.push({ npcId, stacks });
  }
  return entries;
}

export function canUsePartyPocketAsSource(state: GameState, npcId: string): boolean {
  if (getActivePartyIds(state).includes(npcId)) return true;
  return isNpcPermanentlyRemoved(state, npcId) && getPartyPocketStacks(state, npcId).length > 0;
}

export function canUsePartyPocketAsTarget(state: GameState, npcId: string): boolean {
  return getActivePartyIds(state).includes(npcId);
}

/** 永久离场时尽量把口袋物品并入储物箱；箱满余物留在原口袋中，供后续取回 */
export function transferPartyPocketToStorage(state: GameState, npcId: string, reg: ContentRegistry): void {
  const stacks = getPartyPocketStacks(state, npcId);
  if (stacks.length === 0) return;

  const slots = getEffectiveStorageSlots(state).map((st) => (st ? { ...st } : null));
  const leftover: ItemStack[] = [];
  for (const stack of stacks) {
    let remaining = stack.count;
    const maxStack = Math.max(1, reg.items.tryGet(stack.itemId)?.maxStack ?? 999);

    for (const slot of slots) {
      if (remaining <= 0) break;
      if (!slot || slot.itemId !== stack.itemId || slot.count >= maxStack) continue;
      const take = Math.min(maxStack - slot.count, remaining);
      slot.count += take;
      remaining -= take;
    }
    for (let i = 0; i < slots.length && remaining > 0; i++) {
      if (slots[i]) continue;
      const take = Math.min(maxStack, remaining);
      slots[i] = { itemId: stack.itemId, count: take };
      remaining -= take;
    }
    if (remaining > 0) leftover.push({ itemId: stack.itemId, count: remaining });
  }

  state.storageSlots = slots;
  state.storage = aggregateStacks(slots);
  state.storagePositions = storagePositionsFromSlots(slots);
  const pockets = state.partyPockets ?? {};
  state.partyPockets = pockets;
  if (leftover.length > 0) pockets[npcId] = leftover;
  else delete pockets[npcId];
}
