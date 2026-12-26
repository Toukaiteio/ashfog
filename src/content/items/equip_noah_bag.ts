import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'equip_noah_bag',
  nameKey: 'equipment.items.equip_noah_bag.name',
  descKey: 'equipment.items.equip_noah_bag.desc',
  kindKey: 'equipment.slot.backpack',
  rarity: 'unique',
  category: 'equipment',
  maxStack: 1,
  weight: 0.5,
  tone: 'neutral',
  slotTone: 'arcane',
  icon: 'slot_backpack',
  slot: 'backpack',
  durability: 100,
  maxDurability: 100,
  stats: { extraSlots: 6, innerWeightReduction: 0.8 },
  tags: ['bag_container'],
};

export default item;
