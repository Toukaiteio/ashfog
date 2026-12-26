import type { EventNode } from '../../core/types';

const node: EventNode = {
  id: 'exile_drain_room',
  titleKey: 'expansion.map.drain_stone_room',
  phase: 'world',
  bodyLogStyle: 'narrative',
  world: {
    locationKey: 'expansion.map.drain_stone_room',
    env: [],
    intel: [],
    objectives: ['world.obj.main_survive_campus'],
    exits: [
      { labelKey: 'expansion.map.drain_stone_room', targetNodeId: 'dorm_outskirts', statusKey: 'world.exitStatus.open' }
    ],
  },
  textKeys: ['expansion.node.drain_stone_room.p1'],
  choices: [
    {
      id: 'exile_travel_outskirts',
      labelKey: 'expansion.map.dorm_outskirts',
      echoLog: false,
      hideEffectBadges: true,
      effects: [{ type: 'gotoNode', nodeId: 'dorm_outskirts' }],
    },
    {
      id: 'exile_go_drain_survey',
      labelKey: 'expansion.exile.survey_choice',
      echoLog: false,
      hideEffectBadges: true,
      effects: [{ type: 'setFlag', key: 'exile_survey_requested', value: true }],
    },
  ],
};

export default node;
