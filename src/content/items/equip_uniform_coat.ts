import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'equip_uniform_coat',
  nameKey: 'equipment.items.equip_uniform_coat.name',
  descKey: 'equipment.items.equip_uniform_coat.desc',
  kindKey: 'equipment.slot.outerwear',
  rarity: 'common',
  category: 'equipment',
  maxStack: 1,
  weight: 0.6,
  tone: 'neutral',
  slotTone: 'neutral',
  icon: 'slot_outerwear',
  slot: 'outerwear',
  durability: 100,
  maxDurability: 100,
  stats: { defense: 2, antiCorruptionRate: 0.1 },
  clothing: { covers: ['torso'], insulation: 0.35 },
};

export default item;
