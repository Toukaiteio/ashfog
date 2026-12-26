import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'saltbane',
  kindKey: 'item.kind.medicine',
  nameKey: 'item.saltbane.name',
  descKey: 'item.saltbane.desc',
  rarity: 'practical',
  category: 'material',
  maxStack: 20,
  weight: 1,
  useEffects: [
      { type: 'removeItem', itemId: 'saltbane', count: 1 },
      { type: 'modifyStat', target: 'corruption', delta: -12 },
      { type: 'emitLog', key: 'item.log.salt_use', style: 'safe' },
    ],
  tone: 'safe',
  slotTone: 'safe',
  icon: 'pill',
};

export default item;
