import type { ContentRegistry } from '../Registry';
import type { GameState } from '../types';
import { evaluateCondition } from '../ConditionEvaluator';
import { SHOPS, type ShopOffer } from '../../content/economy/shops';
import { festivalFreeTime } from './festivals';
import { addItemWithRouting } from '../itemRouting';
import { STARTING_KRONER } from '../economy';

/** 和节日共用自由活动门槛，避免柜台操作打断主线对白、战斗和旅行。 */
export function currentShop(s: GameState, reg: ContentRegistry) {
  if (!s.wallet?.revealed || !festivalFreeTime(s, reg)) return undefined;
  return SHOPS.find(shop => shop.nodeId === s.locationId && evaluateCondition(shop.condition, { state: s, reg }));
}

export function shopOfferReason(s: GameState, reg: ContentRegistry, offerId: string): string | null {
  const shop = currentShop(s, reg);
  const offer = shop?.offers.find(o => o.id === offerId);
  if (!offer) return reg.t('economy.reason.closed');
  if ((s.wallet?.balance ?? STARTING_KRONER) < offer.price) return reg.t('economy.reason.funds', { price: offer.price });
  // 在副本上运行同一套物品路由，叠满或背包已满时阻止交易，避免扣钱后丢货。
  const probe = structuredClone(s);
  const result = addItemWithRouting(reg, probe, offer.itemId, 1);
  return result.addedCount === 1 && !result.overflow.length ? null : reg.t('economy.reason.space');
}

export function purchasableOffer(s: GameState, reg: ContentRegistry, offerId: string): ShopOffer | undefined {
  return shopOfferReason(s, reg, offerId) ? undefined : currentShop(s, reg)?.offers.find(o => o.id === offerId);
}
