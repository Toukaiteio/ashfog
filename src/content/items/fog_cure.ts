import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'fog_cure',
  kindKey: 'item.kind.medicine',
  nameKey: 'explore.items_extra.fog_cure_name',
  descKey: 'explore.items_extra.fog_cure_desc',
  rarity: 'rare',
  category: 'consumable',
  maxStack: 5,
  weight: 0.2,
  icon: 'medkit',
  tone: 'safe',
  useEffects: [
    { type: 'removeItem', itemId: 'fog_cure', count: 1 },
    { type: 'modifyStat', target: 'hp', delta: 8 },
    { type: 'modifyStat', target: 'corruption', delta: -4 },
  ],
};

export default item;
