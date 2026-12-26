import type { EventNode } from '../../core/types';

const node: EventNode = {
  id: 'region_study_room',
  titleKey: 'expansion.map.study_room',
  phase: 'world',
  guidanceKey: 'expansion.guidance',
  bodyLogStyle: 'narrative',
  onEnterEffects: [{ type: 'updateRegionIntel', regionId: 'study_room', intelLevel: 'visited' }],
  world: {
    locationKey: 'expansion.map.study_room',
    env: [],
    intel: [],
    objectives: ['world.obj.main_survive_campus'],
    exits: [
      { labelKey: 'explore.map.dorm_hall', targetNodeId: 'dorm_hall', statusKey: 'world.exitStatus.open' }
    ],
  },
  textKeys: ['expansion.node.study_room.p1'],
  choices: [
  ],
};

export default node;
