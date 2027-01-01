import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'bread_loaf', nameKey: 'economy.bread.name', descKey: 'economy.bread.desc', kindKey: 'item.kind.food',
  rarity: 'common', category: 'consumable', maxStack: 20, weight: 0.2, tone: 'safe', slotTone: 'safe', icon: 'bread',
  useEffects: [
    { type: 'removeItem', itemId: 'bread_loaf', count: 1 },
    { type: 'modifyStat', target: 'hunger', delta: 14 },
    { type: 'modifyStat', target: 'thirst', delta: -2 },
    { type: 'modifyStat', target: 'nutrition', delta: 3 },
    { type: 'emitLog', key: 'economy.bread.eat', style: 'narrative' },
  ],
};

export default item;
