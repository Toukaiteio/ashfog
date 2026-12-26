import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'clean_water',
  kindKey: 'item.kind.drink',
  nameKey: 'expansion.items.clean_water.name',
  descKey: 'expansion.items.clean_water.desc',
  rarity: 'common',
  category: 'consumable',
  maxStack: 20,
  weight: 0.4,
  tone: 'neutral',
  icon: 'drop',
  useEffects: [
    { type: 'removeItem', itemId: 'clean_water', count: 1 },
    { type: 'modifyStat', target: 'thirst', delta: 20 },
    { type: 'modifyStat', target: 'nutrition', delta: 3 },
  ],
  tags: [],
};

export default item;
