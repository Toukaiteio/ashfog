import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'spare_coat',
  kindKey: 'item.kind.equipment',
  nameKey: 'expansion.items.spare_coat.name',
  descKey: 'expansion.items.spare_coat.desc',
  rarity: 'practical',
  category: 'equipment',
  maxStack: 20,
  weight: 1.5,
  tone: 'neutral',
  icon: 'note',
  slot: 'outerwear',
  durability: 70,
  maxDurability: 70,
  stats: { antiCorruptionRate: 0.08 },
  clothing: { covers: ['torso'], insulation: 0.45 },
  tags: [],
};

export default item;
