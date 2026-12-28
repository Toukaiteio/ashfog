import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'lina_braided_bracelet',
  kindKey: 'item.kind.equipment',
  nameKey: 'equipment.items.lina_braided_bracelet.name',
  descKey: 'equipment.items.lina_braided_bracelet.desc',
  rarity: 'rare',
  category: 'equipment',
  maxStack: 1,
  weight: 0.1,
  tone: 'safe',
  slotTone: 'safe',
  icon: 'slot_accessory',
  slot: 'accessory',
  durability: 100,
  maxDurability: 100,
  stats: {
    corruptionGrowthModifier: -0.15,
    corruptionImpactModifier: -0.35,
    luck: 2,
  },
  tags: [],
};

export default item;
