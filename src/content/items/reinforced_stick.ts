import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'reinforced_stick',
  kindKey: 'item.kind.material',
  nameKey: 'explore.items_extra.reinforced_stick_name',
  descKey: 'explore.items_extra.reinforced_stick_desc',
  rarity: 'practical',
  category: 'equipment',
  maxStack: 1,
  weight: 1.2,
  icon: 'flame',
  tone: 'neutral',
  slot: 'hand',
  tags: ['knockback'],
  durability: 80,
  maxDurability: 80,
  stats: { attack: 12 },
};

export default item;
