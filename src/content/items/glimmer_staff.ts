import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'glimmer_staff',
  kindKey: 'item.kind.material',
  nameKey: 'explore.items_extra.glimmer_staff_name',
  descKey: 'explore.items_extra.glimmer_staff_desc',
  rarity: 'rare',
  category: 'equipment',
  maxStack: 1,
  weight: 1.3,
  icon: 'lamp',
  tone: 'arcane',
  slotTone: 'arcane',
  slot: 'hand',
  tags: ['knockback', 'glimmer_weapon'],
  durability: 80,
  maxDurability: 80,
  stats: { attack: 14 },
};

export default item;
