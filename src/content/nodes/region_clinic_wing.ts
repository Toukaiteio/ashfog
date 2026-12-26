import type { EventNode } from '../../core/types';

const node: EventNode = {
  id: 'region_clinic_wing',
  titleKey: 'expansion.map.clinic_wing',
  phase: 'world',
  guidanceKey: 'expansion.guidance',
  bodyLogStyle: 'narrative',
  world: {
    locationKey: 'expansion.map.clinic_wing',
    env: [],
    intel: [],
    objectives: ['world.obj.main_survive_campus'],
    exits: [
      { labelKey: 'explore.map.teaching_corridor', targetNodeId: 'teaching_corridor', statusKey: 'world.exitStatus.open' },
      { labelKey: 'explore.map.campus_shop', targetNodeId: 'campus_shop', statusKey: 'world.exitStatus.open' }
    ],
  },
  textKeys: ['expansion.node.clinic_wing.p1'],
  choices: [
  ],
};

export default node;
