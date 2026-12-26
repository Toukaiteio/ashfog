import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'jerky',
  kindKey: 'item.kind.food',
  nameKey: 'expansion.items.jerky.name',
  descKey: 'expansion.items.jerky.desc',
  rarity: 'practical',
  category: 'consumable',
  maxStack: 20,
  weight: 0.2,
  tone: 'neutral',
  icon: 'bread',
  useEffects: [
    { type: 'removeItem', itemId: 'jerky', count: 1 },
    { type: 'modifyStat', target: 'hunger', delta: 18 },
    { type: 'modifyStat', target: 'nutrition', delta: 10 },
    { type: 'modifyStat', target: 'thirst', delta: -5 },
  ],
  tags: [],
};

export default item;
