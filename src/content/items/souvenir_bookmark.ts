import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'souvenir_bookmark',
  kindKey: 'item.kind.material',
  nameKey: 'expansion.items.souvenir_bookmark.name',
  descKey: 'expansion.items.souvenir_bookmark.desc',
  rarity: 'common',
  category: 'gift',
  maxStack: 20,
  weight: 0.01,
  tone: 'neutral',
  icon: 'note',
  tags: ["giftable"],
};

export default item;
