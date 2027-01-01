import type { Condition } from '../../core/types';

export interface ShopOffer {
  id: string;
  itemId: string;
  price: number;
}

export interface ShopDefinition {
  id: string;
  nodeId: string;
  titleKey: string;
  condition: Condition;
  offers: ShopOffer[];
}

const groceries: ShopOffer[] = [
  { id: 'bread', itemId: 'bread_loaf', price: 1 },
  { id: 'water', itemId: 'clean_water', price: 1 },
  { id: 'milk', itemId: 'milk', price: 2 },
  { id: 'rations', itemId: 'rations', price: 3 },
  { id: 'jerky', itemId: 'jerky', price: 4 },
  { id: 'soap', itemId: 'coarse_soap', price: 3 },
  { id: 'bandage', itemId: 'bandage', price: 6 },
];

export const SHOPS: readonly ShopDefinition[] = [
  { id: 'canteen', nodeId: 'campus_canteen', titleKey: 'economy.shop.canteen',
    condition: { hasFlag: 'campus_restored' },
    offers: [{ id: 'meal', itemId: 'hot_meal', price: 3 }, ...groceries.filter(o => ['bread', 'water', 'milk'].includes(o.id))] },
  { id: 'campus', nodeId: 'campus_shop', titleKey: 'economy.shop.campus',
    condition: { all: [{ hasFlag: 'campus_restored' }, { hasFlag: 'shop_shutter_fixed' }] }, offers: groceries },
  { id: 'poplar', nodeId: 'poplar_market', titleKey: 'economy.shop.poplar',
    condition: { hasFlag: 'poplar_restored' }, offers: groceries },
];
