import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'equip_uniform_pants',
  nameKey: 'equipment.items.equip_uniform_pants.name',
  descKey: 'equipment.items.equip_uniform_pants.desc',
  kindKey: 'equipment.slot.bottom',
  rarity: 'common',
  category: 'equipment',
  maxStack: 1,
  weight: 0.4,
  tone: 'neutral',
  slotTone: 'neutral',
  icon: 'slot_bottom',
  slot: 'bottom',
  durability: 100,
  maxDurability: 100,
  stats: { defense: 1 },
  clothing: { covers: ['legs'], insulation: 0.4 },
};

export default item;
