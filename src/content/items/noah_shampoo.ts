import type { ItemDef } from '../../core/types';

/**
 * 学生宿舍区隐藏搜刮彩蛋：诺亚用过的洗发水。
 * 预留给送礼系统（tags 含 giftable），无任何使用效果；诺亚永久离场后绝不进入搜刮池。
 */
const item: ItemDef = {
  id: 'noah_shampoo',
  kindKey: 'item.kind.toiletry',
  nameKey: 'item.noah_shampoo.name',
  descKey: 'item.noah_shampoo.desc',
  rarity: 'rare',
  category: 'easter_egg',
  maxStack: 1,
  weight: 0.2,
  tone: 'neutral',
  slotTone: 'arcane',
  icon: 'drop',
  tags: ['giftable'],
  inspectAction: {
    labelKey: 'buff.actions.inspect',
    logKey: 'explore.items.log.shampoo_inspect',
    effects: [{ type: 'unlockAchievement', id: 'ach_shampoo_inspector' }],
  },
};

export default item;
