import type { EventNode } from '../../core/types';

const P = 'explore.node.dorm_outskirts';

/**
 * 宿舍楼外围（低危）：采用地点卡片探索引擎（UI 原位渲染 4 张递进卡片 + 一键采集），
 * 保留节点基础信息供地图移动与进出。
 */
const node: EventNode = {
  id: 'dorm_outskirts',
  titleKey: `${P}.title`,
  phase: 'world',
  bodyLogStyle: 'narrative',
  onEnterEffects: [
    { type: 'updateRegionIntel', regionId: 'dorm_outskirts', intelLevel: 'visited' },
  ],
  world: {
    locationKey: `${P}.title`,
    env: [
      { labelKey: 'world.env.key.fog', keyKey: 'world.env.key.fog', valueKey: 'explore.intel.fog_low', icon: 'cloud-fog', tone: 'safe' },
    ],
    intel: [],
    objectives: ['world.obj.main_survive_campus'],
    exits: [
      { labelKey: 'explore.map.dorm_hall', targetNodeId: 'dorm_hall', statusKey: 'world.exitStatus.open' },
      { labelKey: 'explore.map.dorm_room', targetNodeId: 'dorm_hub', statusKey: 'world.exitStatus.open' },
      { labelKey: 'explore.map.campus_shop', targetNodeId: 'campus_shop', statusKey: 'world.exitStatus.open' },
      { labelKey: 'expansion.map.shed_yard', targetNodeId: 'region_shed_yard', statusKey: 'world.exitStatus.open' },
      { labelKey: 'expansion.map.back_lot', targetNodeId: 'region_back_lot', statusKey: 'world.exitStatus.open' },
    ],
  },
  textKeys: [`${P}.p1`],
  choices: [
    {
      id: 'outskirts_leave_to_hall',
      labelKey: `${P}.c_back`,
      advancesStory: true,
      echoLog: false,
      hideEffectBadges: true,
      effects: [{ type: 'gotoNode', nodeId: 'dorm_hall' }],
    },
  ],
};

export default node;
