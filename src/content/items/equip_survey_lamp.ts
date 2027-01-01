import type { ItemDef } from '../../core/types';
export default { id: 'equip_survey_lamp', nameKey: 'ai_roads.item.lamp_name', descKey: 'ai_roads.item.lamp_desc',
  kindKey: 'equipment.slot.accessory', rarity: 'rare', category: 'equipment', maxStack: 1, weight: 0.4,
  icon: 'slot_accessory', tone: 'arcane', slot: 'accessory', durability: 100, maxDurability: 100,
  stats: { antiCorruptionRate: 0.2 }, tags: [] } satisfies ItemDef;
