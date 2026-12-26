import type { ItemDef } from '../../core/types';

const item: ItemDef = {
  id: 'bandage',
  kindKey: 'item.kind.medicine',
  nameKey: 'explore.items.bandage.name',
  descKey: 'explore.items.bandage.desc',
  rarity: 'common',
  category: 'consumable',
  maxStack: 20,
  weight: 0.2,
  tone: 'safe',
  slotTone: 'safe',
  icon: 'heartbeat',
  useEffects: [
    { type: 'removeItem', itemId: 'bandage', count: 1 },
    { type: 'modifyStat', target: 'hp', delta: 25 },
    { type: 'emitLog', key: 'explore.items.log.bandage', style: 'safe' },
  ],
};

export default item;
