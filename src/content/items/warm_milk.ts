import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'warm_milk',
  kindKey: 'item.kind.drink',
  nameKey: 'explore.items_extra.warm_milk_name',
  descKey: 'explore.items_extra.warm_milk_desc',
  rarity: 'practical',
  category: 'consumable',
  maxStack: 10,
  weight: 0.3,
  icon: 'drop',
  tone: 'safe',
  useEffects: [
    { type: 'removeItem', itemId: 'warm_milk', count: 1 },
    { type: 'modifyStat', target: 'thirst', delta: 18 },
    { type: 'modifyStat', target: 'nutrition', delta: 10 },
    { type: 'modifyStat', target: 'hp', delta: 6 },
  ],
};

export default item;
