import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'equip_uniform_shoes',
  nameKey: 'equipment.items.equip_uniform_shoes.name',
  descKey: 'equipment.items.equip_uniform_shoes.desc',
  kindKey: 'equipment.slot.shoes',
  rarity: 'common',
  category: 'equipment',
  maxStack: 1,
  weight: 0.6,
  tone: 'neutral',
  slotTone: 'neutral',
  icon: 'slot_shoes',
  slot: 'shoes',
  durability: 100,
  maxDurability: 100,
  stats: { defense: 0 },
  clothing: { covers: ['feet'], insulation: 0.2 },
};

export default item;
