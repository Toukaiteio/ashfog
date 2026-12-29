import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'equip_uniform_shirt',
  nameKey: 'equipment.items.equip_uniform_shirt.name',
  descKey: 'equipment.items.equip_uniform_shirt.desc',
  kindKey: 'equipment.slot.top',
  rarity: 'common',
  category: 'equipment',
  maxStack: 1,
  weight: 0.3,
  tone: 'neutral',
  slotTone: 'neutral',
  icon: 'slot_top',
  slot: 'top',
  durability: 100,
  maxDurability: 100,
  stats: { defense: 1 },
  clothing: { covers: ['torso'], insulation: 0.4 },
};

export default item;
