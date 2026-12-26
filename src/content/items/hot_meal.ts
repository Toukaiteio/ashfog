import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'hot_meal',
  kindKey: 'item.kind.food',
  nameKey: 'explore.items_extra.hot_meal_name',
  descKey: 'explore.items_extra.hot_meal_desc',
  rarity: 'practical',
  category: 'consumable',
  maxStack: 10,
  weight: 0.5,
  icon: 'vending',
  tone: 'safe',
  useEffects: [
    { type: 'removeItem', itemId: 'hot_meal', count: 1 },
    { type: 'modifyStat', target: 'hunger', delta: 35 },
    { type: 'modifyStat', target: 'nutrition', delta: 30 },
    { type: 'modifyStat', target: 'hp', delta: 8 },
  ],
};

export default item;
