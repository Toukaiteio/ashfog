import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'souvenir_mint',
  kindKey: 'item.kind.material',
  nameKey: 'expansion.items.souvenir_mint.name',
  descKey: 'expansion.items.souvenir_mint.desc',
  rarity: 'common',
  category: 'gift',
  maxStack: 20,
  weight: 0.01,
  tone: 'neutral',
  icon: 'note',
  tags: ["giftable"],
};

export default item;
