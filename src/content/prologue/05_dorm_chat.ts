import type { EventNode } from '../../core/types';

const node: EventNode = {
  id: 'prologue_dorm_chat',
  titleKey: 'prologue.node.prologue_dorm_chat.title',
  phase: 'prologue',
  world: {
    locationKey: 'prologue.node.prologue_dorm_chat.title',
    env: [],
    intel: [],
    objectives: ['world.obj.settle_dorm'],
    exits: [],
  },
  textKeys: [
    'prologue.node.prologue_dorm_chat.p1',
    'prologue.node.prologue_dorm_chat.p2',
    'prologue.node.prologue_dorm_chat.p3',
    'prologue.node.prologue_dorm_chat.p4',
  ],
  choices: [
    {
      id: 'dorm_eat_bread',
      labelKey: 'prologue.node.prologue_dorm_chat.c_eat_bread',
      condition: { hasItem: 'warm_bread', count: 1 },
      echoLog: false,
      effects: [{ type: 'useItem', itemId: 'warm_bread' }],
    },
    {
      id: 'dorm_chat_town',
      labelKey: 'prologue.node.prologue_dorm_chat.c_chat_town',
      condition: { not: { hasFlag: 'talked_poplar_town' } },
      echoLog: false,
      effects: [
        { type: 'modifyNpcAffection', npcId: 'noah', delta: 5 },
        { type: 'setFlag', key: 'talked_poplar_town', value: true },
        {
          type: 'emitLog',
          style: 'narrative',
          keys: [
            'prologue.node.prologue_dorm_chat.log_town_1',
            'prologue.node.prologue_dorm_chat.log_town_2',
            'prologue.node.prologue_dorm_chat.log_town_3',
            'prologue.node.prologue_dorm_chat.log_town_4',
          ],
        },
      ],
    },
    {
      id: 'dorm_chat_ask_lamp',
      labelKey: 'prologue.node.prologue_dorm_chat.c_ask_lamp',
      condition: { all: [{ hasFlag: 'talked_poplar_town' }, { not: { hasFlag: 'asked_noah_lamp' } }] },
      echoLog: false,
      effects: [
        { type: 'modifyNpcAffection', npcId: 'noah', delta: 2 },
        { type: 'setFlag', key: 'asked_noah_lamp', value: true },
        { type: 'setFlag', key: 'mentioned_train_lamp', value: true },
        {
          type: 'emitLog',
          style: 'narrative',
          keys: [
            'prologue.node.prologue_dorm_chat.log_ask_1',
            'prologue.node.prologue_dorm_chat.log_ask_2',
            'prologue.node.prologue_dorm_chat.log_ask_3',
            'prologue.node.prologue_dorm_chat.log_ask_4',
            'prologue.node.prologue_dorm_chat.log_ask_5',
          ],
        },
      ],
    },
    {
      id: 'dorm_rest',
      labelKey: 'prologue.node.prologue_dorm_chat.c_rest',
      condition: { hasFlag: 'asked_noah_lamp' },
      echoLog: false,
      effects: [{ type: 'gotoNode', nodeId: 'prologue_day2_morning' }],
    },
  ],
};

export default node;
