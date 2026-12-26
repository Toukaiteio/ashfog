import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'ember_stone',
  kindKey: 'item.kind.fuel',
  nameKey: 'item.ember_stone.name',
  descKey: 'item.ember_stone.desc',
  rarity: 'practical',
  category: 'material',
  maxStack: 20,
  weight: 1,
  useEffects: [
      { type: 'removeItem', itemId: 'ember_stone', count: 1 },
      { type: 'modifyStat', target: 'corruption', delta: -4 },
      { type: 'emitLog', key: 'item.log.ember_use', style: 'safe' },
    ],
  tone: 'warn',
  slotTone: 'warn',
  icon: 'flame',
};

export default item;
