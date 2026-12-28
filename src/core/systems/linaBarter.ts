import type { GameEngine } from '../GameEngine';
import type { GameState } from '../types';

export interface LinaBarterOffer {
  id: string;
  costItem: string;
  costCount: number;
  gainItem: string;
  gainCount: number;
  limitFlag?: string;
  noteKey?: string;
  dynamic: boolean;
}

/** 莉娜固定货架（基础代价；拒绝艾琳支线后由 lina_barter_cost_doubled 统一翻倍） */
export const LINA_STATIC_TRADES = [
  { id: 'stone_for_can', costItem: 'stone_shard', costCount: 1, gainItem: 'energy_can', gainCount: 1 },
  { id: 'junk_for_water', costItem: 'campus_junk', costCount: 1, gainItem: 'moss_water', gainCount: 2 },
  { id: 'rations_for_stick', costItem: 'rations', costCount: 1, gainItem: 'wooden_stick', gainCount: 1 },
  {
    id: 'stone_for_dress_box',
    costItem: 'stone_shard',
    costCount: 2,
    gainItem: 'item_wrapped_dress_box',
    gainCount: 1,
    limitFlag: 'barter_dress_box_done',
    noteKey: 'equipment.note.lina_dress_box',
  },
] as const;

export function isLinaBarterCostDoubled(state: GameState): boolean {
  return state.player.flags.lina_barter_cost_doubled === true;
}

export function canExchangeLinaOffer(engine: GameEngine, offer: LinaBarterOffer): boolean {
  const s = engine.store.getState();
  if (offer.limitFlag && s.player.flags[offer.limitFlag] === true) return false;
  if ((s.inventory[offer.costItem] ?? 0) < offer.costCount) return false;
  const alreadyHeld = (s.inventory[offer.gainItem] ?? 0) - (offer.costItem === offer.gainItem ? offer.costCount : 0);
  return alreadyHeld + offer.gainCount <= (engine.reg.items.get(offer.gainItem).maxStack ?? 999);
}

/** 生成当前莉娜全部可交换列表（固定货架 + 每日轮换货架），已计入拒绝支线的代价翻倍 */
export function getLinaBarterOffers(engine: GameEngine): LinaBarterOffer[] {
  const s = engine.store.getState();
  const reg = engine.reg;
  const mult = isLinaBarterCostDoubled(s) ? 2 : 1;

  const offers: LinaBarterOffer[] = LINA_STATIC_TRADES.map((t) => ({
    ...t,
    costCount: t.costCount * mult,
    dynamic: false,
  }));

  const dyn = s.npcDynamic;
  const demands = dyn.linaDemandIds ?? [];
  const offerIds = (dyn.linaOfferIds ?? []).filter((id) => reg.items.tryGet(id));
  const costCandidates = ['stone_shard', 'mat_cloth', 'mat_tape', 'rations', 'mat_dust'];

  offerIds.forEach((itemId, idx) => {
    const itemDef = reg.items.get(itemId);
    const weightCost = Math.max(1, Math.round((itemDef.weight || 0.2) * 2));
    const costItem = costCandidates[(idx + itemId.length) % costCandidates.length];
    const demanded = demands.includes(costItem);
    const baseCount = Math.max(1, Math.min(3, Math.ceil(weightCost + itemDef.rarity.length / 5)));
    const costCount = (demanded ? Math.max(1, Math.ceil(baseCount * 0.62)) : baseCount) * mult;
    const gainCount = itemId === 'parcel_old' ? 1 : itemId === 'mat_cloth' || itemId === 'mat_tape' ? 2 : 1;
    offers.push({
      id: `lina_dyn_${idx}_${itemId}`,
      costItem,
      costCount,
      gainItem: itemId,
      gainCount,
      dynamic: true,
    });
  });

  return offers;
}
