import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'milk',
  kindKey: 'item.kind.drink',
  nameKey: 'explore.items.milk.name',
  descKey: 'explore.items.milk.desc',
  rarity: 'practical',
  category: 'consumable',
  maxStack: 20,
  weight: 0.3,
  tone: 'safe',
  slotTone: 'arcane',
  icon: 'drop',
  tags: ['giftable'],
  useEffects: [
    { type: 'removeItem', itemId: 'milk', count: 1 },
    { type: 'modifyStat', target: 'hunger', delta: 10 },
    { type: 'modifyStat', target: 'thirst', delta: 15 },
    { type: 'modifyStat', target: 'nutrition', delta: 8 },
    { type: 'emitLog', key: 'explore.items.log.milk', style: 'safe' },
  ],
};

export default item;
