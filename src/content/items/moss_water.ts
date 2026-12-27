import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'moss_water',
  kindKey: 'item.kind.water',
  nameKey: 'item.moss_water.name',
  descKey: 'item.moss_water.desc',
  rarity: 'common',
  category: 'consumable',
  maxStack: 20,
  weight: 1,
  useEffects: [
      { type: 'removeItem', itemId: 'moss_water', count: 1 },
      { type: 'modifyStat', target: 'thirst', delta: 20 },
      { type: 'modifyStat', target: 'aether', delta: 8 },
      { type: 'emitLog', key: 'item.log.water_use', style: 'safe' },
    ],
  tone: 'safe',
  slotTone: 'safe',
  icon: 'drop',
};

export default item;
