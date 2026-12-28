import type { EventNode } from '../../core/types';

/** 校园后的空地：寻找艾琳随机事件链阶段 2 / 3 发生地 */
const node: EventNode = {
  id: 'region_back_lot',
  titleKey: 'expansion.map.back_lot',
  phase: 'world',
  bodyLogStyle: 'narrative',
  world: {
    locationKey: 'expansion.map.back_lot',
    env: [],
    intel: [],
    objectives: ['world.obj.main_survive_campus'],
    exits: [
      { labelKey: 'explore.map.dorm_outskirts', targetNodeId: 'dorm_outskirts', statusKey: 'world.exitStatus.open' },
      { labelKey: 'explore.map.dorm_hall', targetNodeId: 'dorm_hall', statusKey: 'world.exitStatus.open' },
    ],
  },
  textKeys: ['expansion.node.back_lot.p1'],
  choices: [
    {
      id: 'back_lot_explore',
      labelKey: 'expansion.node.back_lot.c_explore',
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'advanceTime', minutes: 15 },
      ],
    },
    {
      id: 'back_lot_return_hall',
      labelKey: 'explore.map.dorm_hall',
      advancesStory: true,
      echoLog: false,
      hideEffectBadges: true,
      effects: [{ type: 'gotoNode', nodeId: 'dorm_hall' }],
    },
  ],
};

export default node;
