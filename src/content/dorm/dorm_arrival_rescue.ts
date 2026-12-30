import type { EventNode } from '../../core/types';

const P = 'dorm.dorm_arrival_rescue';

const enterHubEffects = [
  { type: 'setFlag', key: 'prologue_completed', value: true } as const,
  { type: 'acceptQuest', questId: 'main_survive_campus' } as const,
  { type: 'setObjective', textKey: 'world.obj.main_survive_campus' } as const,
  { type: 'gotoNode', nodeId: 'dorm_hub' } as const,
];

const node: EventNode = {
  id: 'dorm_arrival_rescue',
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
  onEnterEffects: [{ type: 'grantNoahBag' }],
  textKeys: [`${P}.p1`, `${P}.p2`, `${P}.p3`, `${P}.p4`],
  choices: [
    {
      id: 'arrive_rescue_settle',
      labelKey: `${P}.c_settle`,
      advancesStory: true,
      echoLog: false,
      effects: [{ type: 'acceptQuest', questId: 'side_care_noah' }, ...enterHubEffects],
    },
  ],
};

export default node;
