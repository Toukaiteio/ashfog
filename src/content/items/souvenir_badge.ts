import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'souvenir_badge',
  kindKey: 'item.kind.material',
  nameKey: 'expansion.items.souvenir_badge.name',
  descKey: 'expansion.items.souvenir_badge.desc',
  rarity: 'common',
  category: 'gift',
  maxStack: 20,
  weight: 0.01,
  tone: 'neutral',
  icon: 'note',
  tags: ["giftable"],
};

export default item;
