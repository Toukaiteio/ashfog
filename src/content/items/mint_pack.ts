import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'mint_pack',
  kindKey: 'item.kind.drink',
  nameKey: 'expansion.items.mint_pack.name',
  descKey: 'expansion.items.mint_pack.desc',
  rarity: 'practical',
  category: 'consumable',
  maxStack: 20,
  weight: 0.08,
  tone: 'neutral',
  icon: 'note',
  useEffects: [
    { type: 'removeItem', itemId: 'mint_pack', count: 1 },
    { type: 'modifyStat', target: 'thirst', delta: 10 },
    { type: 'modifyStat', target: 'corruption', delta: -3 },
  ],
  tags: [],
};

export default item;
