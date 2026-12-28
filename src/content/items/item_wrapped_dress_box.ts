import type { ItemDef } from '../../core/types';
import { KNOWN_LINA_AILIN_MASTER_SERVANT_FLAG } from '../../core/gifts';

const item: ItemDef = {
  id: 'item_wrapped_dress_box',
  nameKey: 'equipment.items.item_wrapped_dress_box.name',
  descKey: 'equipment.items.item_wrapped_dress_box.desc',
  kindKey: 'equipment.kind.gift',
  rarity: 'unique',
  category: 'gift',
  maxStack: 1,
  weight: 0.8,
  tone: 'neutral',
  slotTone: 'warn',
  icon: 'gift_box',
  tags: ['giftable', 'easter_egg'],
  giftConfig: {
    enumerableTargets: ['lina', 'ailin', 'noah'],
    validTargets: ['noah'],
    condition: { npcAttitude: 'noah', op: 'gte', value: 40 },
    conditionFailLogKey: 'equipment.gift.dress_box_need_affection',
    conditionFailRules: [
      {
        condition: { npcAttitude: 'noah', op: 'lt', value: 20 },
        logKeys: [
          'equipment.gift.dress_box_reject_noah_low_1',
          'equipment.gift.dress_box_reject_noah_low_2',
        ],
      },
      {
        condition: {
          all: [
            { npcAttitude: 'noah', op: 'gte', value: 20 },
            { npcAttitude: 'noah', op: 'lt', value: 40 },
          ],
        },
        logKeys: [
          'equipment.gift.dress_box_reject_noah_mid_1',
          'equipment.gift.dress_box_reject_noah_mid_2',
        ],
      },
    ],
    rejectReplies: {
      lina: [{ logKey: 'equipment.gift.dress_box_reject_lina' }],
      ailin: [
        {
          condition: { hasFlag: KNOWN_LINA_AILIN_MASTER_SERVANT_FLAG },
          logKey: 'equipment.gift.dress_box_reject_ailin_master',
        },
        { logKey: 'equipment.gift.dress_box_reject_ailin' },
      ],
    },
  },
};

export default item;
