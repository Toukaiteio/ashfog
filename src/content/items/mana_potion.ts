import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'mana_potion',
  kindKey: 'item.kind.medicine',
  nameKey: 'explore.items_extra.mana_potion_name',
  descKey: 'explore.items_extra.mana_potion_desc',
  rarity: 'practical',
  category: 'consumable',
  maxStack: 10,
  weight: 0.2,
  icon: 'medkit',
  tone: 'arcane',
  slotTone: 'arcane',
  useEffects: [
    { type: 'removeItem', itemId: 'mana_potion', count: 1 },
    { type: 'modifyStat', target: 'aether', delta: 30 },
  ],
};

export default item;
