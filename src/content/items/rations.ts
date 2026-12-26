import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'rations',
  kindKey: 'item.kind.food',
  nameKey: 'item.rations.name',
  descKey: 'item.rations.desc',
  rarity: 'common',
  category: 'consumable',
  maxStack: 20,
  weight: 1,
  useEffects: [
      { type: 'removeItem', itemId: 'rations', count: 1 },
      { type: 'modifyStat', target: 'hp', delta: 10 },
      { type: 'modifyStat', target: 'hunger', delta: 22 },
      { type: 'modifyStat', target: 'nutrition', delta: -2 },
      { type: 'emitLog', key: 'item.log.food_use', style: 'safe' },
    ],
  tone: 'neutral',
  slotTone: 'safe',
  icon: 'bread',
};

export default item;
