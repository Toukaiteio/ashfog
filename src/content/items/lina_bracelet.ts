import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'lina_bracelet',
  kindKey: 'item.kind.equipment',
  nameKey: 'equipment.items.lina_bracelet.name',
  descKey: 'equipment.items.lina_bracelet.desc',
  rarity: 'unique',
  category: 'equipment',
  maxStack: 1,
  weight: 0.1,
  tone: 'arcane',
  slotTone: 'arcane',
  icon: 'slot_accessory',
  slot: 'accessory',
  durability: 100,
  maxDurability: 100,
  stats: {
    corruptionGrowthModifier: -0.5,
    corruptionImpactModifier: -0.8,
    manaRegenPerMinute: 0.5,
  },
  tags: [],
};

export default item;
