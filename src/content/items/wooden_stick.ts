import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'wooden_stick',
  kindKey: 'item.kind.material',
  nameKey: 'explore.items.wooden_stick.name',
  descKey: 'explore.items.wooden_stick.desc',
  rarity: 'practical',
  category: 'equipment',
  maxStack: 10,
  weight: 0.4,
  tone: 'neutral',
  slotTone: 'neutral',
  icon: 'flame',
  slot: 'hand',
  tags: ['knockback'],
  durability: 100,
  maxDurability: 100,
  stats: { attack: 3 },
};

export default item;
