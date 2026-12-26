import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'energy_can',
  kindKey: 'item.kind.food',
  nameKey: 'explore.items.energy_can.name',
  descKey: 'explore.items.energy_can.desc',
  rarity: 'practical',
  category: 'consumable',
  maxStack: 20,
  weight: 0.8,
  tone: 'safe',
  slotTone: 'safe',
  icon: 'bowl-food',
  useEffects: [
    { type: 'removeItem', itemId: 'energy_can', count: 1 },
    { type: 'modifyStat', target: 'hunger', delta: 30 },
    { type: 'modifyStat', target: 'nutrition', delta: 20 },
    { type: 'emitLog', key: 'explore.items.log.energy_can', style: 'safe' },
  ],
};

export default item;
