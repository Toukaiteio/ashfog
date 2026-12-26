import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'warm_bread',
  kindKey: 'item.kind.food',
  nameKey: 'item.warm_bread.name',
  descKey: 'item.warm_bread.desc',
  rarity: 'common',
  category: 'consumable',
  maxStack: 10,
  weight: 0,
  tone: 'safe',
  slotTone: 'safe',
  icon: 'bread',
  useEffects: [
    { type: 'removeItem', itemId: 'warm_bread', count: 1 },
    { type: 'modifyStat', target: 'hunger', delta: 15 },
    { type: 'modifyStat', target: 'thirst', delta: 10 },
    { type: 'modifyStat', target: 'nutrition', delta: 5 },
    {
      type: 'emitLog',
      style: 'narrative',
      keys: [
        'prologue.node.prologue_dorm_chat.log_bread_1',
        'prologue.node.prologue_dorm_chat.log_bread_2',
      ],
    },
  ],
};

export default item;
