import type { EventNode } from '../../core/types';

const P = 'dorm.dorm_arrival_missing';

const enterHubEffects = [
  { type: 'setFlag', key: 'prologue_completed', value: true } as const,
  { type: 'acceptQuest', questId: 'main_survive_campus' } as const,
  { type: 'setObjective', textKey: 'world.obj.main_survive_campus' } as const,
  { type: 'gotoNode', nodeId: 'dorm_hub' } as const,
];

const node: EventNode = {
  id: 'dorm_arrival_missing',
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
  textKeys: [`${P}.p1`, `${P}.p2`, `${P}.p3`, `${P}.p4`],
  choices: [
    {
      id: 'arrive_missing_find',
      labelKey: `${P}.c_find`,
      advancesStory: true,
      npcId: 'noah',
      condition: { not: { hasFlag: 'arrival_missing_decided' } },
      echoLog: false,
      effects: [
        { type: 'acceptQuest', questId: 'side_find_noah' },
        { type: 'setFlag', key: 'arrival_missing_decided', value: true },
        { type: 'emitLog', style: 'narrative', keys: [`${P}.log_find_1`, `${P}.log_find_2`] },
      ],
    },
    {
      id: 'arrive_missing_abandon',
      labelKey: `${P}.c_abandon`,
      advancesStory: true,
      npcId: 'noah',
      condition: { not: { hasFlag: 'arrival_missing_decided' } },
      warningKey: 'ui.warning.major_story_impact',
      echoLog: false,
      effects: [
        { type: 'removeNpcPermanently', npcId: 'noah' },
        { type: 'setFlag', key: 'arrival_missing_decided', value: true },
        { type: 'emitLog', style: 'narrative', keys: [`${P}.log_abandon_1`, `${P}.log_abandon_2`] },
      ],
    },
    {
      id: 'arrive_missing_luggage',
      labelKey: `${P}.c_start_luggage`,
      advancesStory: true,
      condition: { hasFlag: 'arrival_missing_decided' },
      echoLog: false,
      effects: enterHubEffects,
    },
  ],
};

export default node;
