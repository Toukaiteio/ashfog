import type { EventNode } from '../../core/types';

const node: EventNode = {
  id: 'world.fog_ruins',
  titleKey: 'wasteland.node.world_ruins.title',
  phase: 'world',
  world: {
    locationKey: 'world.loc.ruins',
    env: [
      { labelKey: 'world.env.fog_high', keyKey: 'world.env.key.fog', valueKey: 'world.env.val.fog_high', icon: 'cloud-fog', tone: 'danger' },
      { labelKey: 'world.env.ruins_shelter', keyKey: 'world.env.key.shelter', valueKey: 'world.env.val.shelter', icon: 'shield', tone: 'safe' },
    ],
    intel: [
      { labelKey: 'world.intel.safety_low', keyKey: 'world.intel.key.safety', valueKey: 'world.intel.val.low', cardLabelKey: 'world.intel.card.safety', cardValueKey: 'world.intel.val.low', tone: 'danger' },
      { labelKey: 'world.intel.scavenge_high', keyKey: 'world.intel.key.scavenge', valueKey: 'world.intel.val.scavenge_high', cardLabelKey: 'world.intel.card.scavenge', cardValueKey: 'world.intel.val.scavenge_high', tone: 'arcane' },
      { labelKey: 'world.intel.ward_0', keyKey: 'world.intel.key.ward', valueKey: 'world.intel.val.ward_none', cardLabelKey: 'world.intel.card.ward', cardValueKey: 'world.intel.cardval.ward_none', tone: 'danger' },
    ],
    objectives: ['world.obj.search_ruins', 'world.obj.keep_corruption_low'],
    exits: [
      { labelKey: 'world.exit.wasteland', targetNodeId: 'world.sandbox_hub' },
      { labelKey: 'world.exit.watchtower', statusKey: 'world.exitStatus.fog_blocked' },
    ],
  },
  textKeys: ['wasteland.node.world_ruins.p1', 'wasteland.node.world_ruins.p2'],
  choices: [
    {
      id: 'ruins_search',
      labelKey: 'wasteland.node.world_ruins.c_search',
      risk: 'warn',
      effects: [
        { type: 'advanceTime', minutes: 20 },
        { type: 'modifyStat', target: 'corruption', delta: 6 },
        { type: 'addItem', itemId: 'relic_shard', count: 1 },
        { type: 'emitLog', key: 'wasteland.log.ruins_found', style: 'relic' },
      ],
    },
    {
      id: 'ruins_back',
      labelKey: 'wasteland.node.world_ruins.c_back',
      risk: 'neutral',
      effects: [{ type: 'gotoNode', nodeId: 'world.sandbox_hub' }],
    },
  ],
};

export default node;
