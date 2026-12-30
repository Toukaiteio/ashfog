import type { EventNode, Effect } from '../../core/types';

const P = 'dorm.dorm_arrival_alone';

const enterHubEffects: Effect[] = [
  { type: 'setFlag', key: 'prologue_completed', value: true },
  { type: 'acceptQuest', questId: 'main_survive_campus' },
  { type: 'setObjective', textKey: 'world.obj.main_survive_campus' },
  { type: 'gotoNode', nodeId: 'dorm_hub' },
];

const node: EventNode = {
  id: 'dorm_arrival_alone',
  titleKey: `${P}.title`,
  phase: 'prologue',
  mapRegion: 'oran_campus',
  mapNodeId: 'dorm_hub',
  mapEffect: 'ashfog',
  world: {
    locationKey: `${P}.title`,
    env: [],
    intel: [],
    objectives: ['world.obj.main_survive_campus'],
    exits: [],
  },
  textKeys: [`${P}.p1`, `${P}.p2`, `${P}.p3`],
  choices: [
    {
      id: 'arrive_alone_find',
      labelKey: `${P}.c_find`,
      advancesStory: true,
      npcId: 'noah',
      condition: { not: { hasFlag: 'arrival_alone_decided' } },
      echoLog: false,
      effects: [
        { type: 'acceptQuest', questId: 'side_find_noah_estranged' },
        { type: 'setFlag', key: 'arrival_alone_decided', value: true },
        { type: 'emitLog', style: 'narrative', keys: [`${P}.log_find_1`, `${P}.log_find_2`] },
      ],
    },
    {
      id: 'arrive_alone_self',
      labelKey: `${P}.c_self`,
      advancesStory: true,
      condition: { not: { hasFlag: 'arrival_alone_decided' } },
      echoLog: false,
      effects: [
        { type: 'setFlag', key: 'arrival_alone_decided', value: true },
        { type: 'emitLog', style: 'narrative', keys: [`${P}.log_self_1`] },
      ],
    },
    {
      id: 'arrive_alone_luggage',
      labelKey: `${P}.c_start_luggage`,
      advancesStory: true,
      condition: { hasFlag: 'arrival_alone_decided' },
      echoLog: false,
      effects: enterHubEffects,
    },
  ],
};

export default node;
