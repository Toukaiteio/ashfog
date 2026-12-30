import type { EventNode } from '../../core/types';

const P = 'dorm.awaken_rescue_noah';

const node: EventNode = {
  id: 'awaken_rescue_noah',
  titleKey: `${P}.title`,
  phase: 'world',
  mapRegion: 'oran_campus',
  mapNodeId: 'central_plaza',
  mapEffect: 'ashfog',
  bodyLogStyle: 'narrative',
  textKeys: Array.from({ length: 12 }, (_, i) => `${P}.p${i + 1}`),
  choices: [
    {
      id: 'rescue_return_dorm',
      labelKey: `${P}.c_return`,
      advancesStory: true,
      echoLog: false,
      effects: [{ type: 'gotoNode', nodeId: 'dorm_arrival_rescue' }],
    },
  ],
};

export default node;
