import { z } from 'zod';

export type LocationCardStatus = 'unvisited' | 'active' | 'cleared';

export interface LocationCardProgress {
  status: LocationCardStatus;
  visible: boolean;
  expanded: boolean;
}

export const LocationCardProgressSchema = z.object({
  status: z.enum(['unvisited', 'active', 'cleared']),
  visible: z.boolean(),
  expanded: z.boolean(),
});

export const LocationCardsMapSchema = z.record(z.string(), LocationCardProgressSchema);

export type CardIconName = 'vending' | 'note' | 'beast' | 'medkit' | 'lamp' | 'lock' | 'check';

/** 卡片选项右侧的语义化扁平小标签 */
export type CardChoiceTagKind = 'time' | 'pollute' | 'mana' | 'safe' | 'battle' | 'tool';

export interface CardChoiceTag {
  kind: CardChoiceTagKind;
  /** 标签文案 i18n key */
  textKey: string;
}

export interface CardChoiceDef {
  id: string;
  labelKey: string;
  /** 右侧语义化标签（扁平小 tag，按 kind 着色） */
  tags?: CardChoiceTag[];
  condition?: 'has_bolt' | 'has_scout' | 'has_stick';
  manaCost?: number;
}

export interface LocationCardDef {
  id: string;
  regionId: string;
  icon: CardIconName;
  titleKey: string;
  descKey: string;
  progress: number;
  startsVisible: boolean;
  order: number;
  choices: CardChoiceDef[];
}

export const DORM_OUTSKIRTS_CARDS: LocationCardDef[] = [
  {
    id: 'outskirts_vending',
    regionId: 'dorm_outskirts',
    icon: 'vending',
    titleKey: 'explore.cards.title_vending',
    descKey: 'explore.node.dorm_outskirts.vend_encounter',
    progress: 25,
    startsVisible: true,
    order: 1,
    choices: [
      { id: 'vend_hit', labelKey: 'explore.card_choices.vend_hit', tags: [{ kind: 'time', textKey: 'explore.card_tags.time_short' }] },
      { id: 'vend_check', labelKey: 'explore.card_choices.vend_check', tags: [{ kind: 'time', textKey: 'explore.card_tags.time_short' }] },
    ],
  },
  {
    id: 'outskirts_bench',
    regionId: 'dorm_outskirts',
    icon: 'note',
    titleKey: 'explore.cards.title_bench',
    descKey: 'explore.node.dorm_outskirts.find_flyer_desc',
    progress: 25,
    startsVisible: true,
    order: 2,
    choices: [
      { id: 'bench_read', labelKey: 'explore.card_choices.bench_read', tags: [{ kind: 'time', textKey: 'explore.card_tags.time_short' }] },
    ],
  },
  {
    id: 'outskirts_dog',
    regionId: 'dorm_outskirts',
    icon: 'beast',
    titleKey: 'explore.cards.title_dog',
    descKey: 'explore.node.dorm_outskirts.find_dog_desc',
    progress: 25,
    startsVisible: true,
    order: 3,
    choices: [
      { id: 'dog_sneak', labelKey: 'explore.card_choices.dog_sneak', tags: [{ kind: 'mana', textKey: 'explore.card_tags.mana_cost' }], condition: 'has_bolt', manaCost: 8 },
      { id: 'dog_fight', labelKey: 'explore.card_choices.dog_fight', tags: [{ kind: 'battle', textKey: 'explore.card_tags.battle' }] },
      { id: 'dog_avoid', labelKey: 'explore.card_choices.dog_avoid', tags: [{ kind: 'time', textKey: 'explore.card_tags.time_10m' }, { kind: 'pollute', textKey: 'explore.card_tags.pollution' }] },
    ],
  },
  {
    id: 'outskirts_medkit',
    regionId: 'dorm_outskirts',
    icon: 'medkit',
    titleKey: 'explore.cards.title_medkit',
    descKey: 'explore.node.dorm_outskirts.find_box_desc',
    progress: 25,
    startsVisible: false,
    order: 4,
    choices: [
      { id: 'box_direct', labelKey: 'explore.card_choices.box_direct', tags: [{ kind: 'time', textKey: 'explore.card_tags.time_cost' }, { kind: 'pollute', textKey: 'explore.card_tags.pollution' }] },
      { id: 'box_scout', labelKey: 'explore.card_choices.box_scout', tags: [{ kind: 'mana', textKey: 'explore.card_tags.mana_cost' }], condition: 'has_scout', manaCost: 6 },
      { id: 'box_stick', labelKey: 'explore.card_choices.box_stick', tags: [{ kind: 'tool', textKey: 'explore.card_tags.need_tool' }], condition: 'has_stick' },
    ],
  },
];
