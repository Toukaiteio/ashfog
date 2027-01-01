import type { EventChoice } from '../../core/types';
import { SHOPS } from './shops';

export function shopChoices(nodeId: string): EventChoice[] {
  const shop = SHOPS.find(s => s.nodeId === nodeId);
  return shop ? [{ id: `shop_${shop.id}`, labelKey: 'economy.open', echoLog: false,
    visibleWhen: shop.condition, openPanel: 'shop', effects: [] }] : [];
}
