import type { EventNode } from '../../core/types';

const node: EventNode = {
  id: 'world.fog_ruins',
  titleKey: 'node.world_ruins.title',
  phase: 'world',
  world: {
    locationKey: 'loc.ruins',
    env: [
      { labelKey: 'env.fog_high', keyKey: 'env.key.fog', valueKey: 'env.val.fog_high', icon: 'cloud-fog', tone: 'danger' },
      { labelKey: 'env.ruins_shelter', keyKey: 'env.key.shelter', valueKey: 'env.val.shelter', icon: 'shield', tone: 'safe' },
    ],
    intel: [
      { labelKey: 'intel.safety_low', keyKey: 'intel.key.safety', valueKey: 'intel.val.low', cardLabelKey: 'intel.card.safety', cardValueKey: 'intel.val.low', tone: 'danger' },
      { labelKey: 'intel.scavenge_high', keyKey: 'intel.key.scavenge', valueKey: 'intel.val.scavenge_high', cardLabelKey: 'intel.card.scavenge', cardValueKey: 'intel.val.scavenge_high', tone: 'arcane' },
      { labelKey: 'intel.ward_0', keyKey: 'intel.key.ward', valueKey: 'intel.val.ward_none', cardLabelKey: 'intel.card.ward', cardValueKey: 'intel.cardval.ward_none', tone: 'danger' },
    ],
    objectives: ['obj.search_ruins', 'obj.keep_corruption_low'],
    exits: [
      { labelKey: 'exit.wasteland', targetNodeId: 'world.sandbox_hub' },
      { labelKey: 'exit.watchtower', statusKey: 'exitStatus.fog_blocked' },
    ],
  },
  textKeys: ['node.world_ruins.p1', 'node.world_ruins.p2'],
  choices: [
    {
      id: 'ruins_search',
      labelKey: 'node.world_ruins.c_search',
      risk: 'warn',
      effects: [
        { type: 'advanceTime', minutes: 20 },
        { type: 'modifyStat', target: 'corruption', delta: 6 },
        { type: 'addItem', itemId: 'relic_shard', count: 1 },
        { type: 'emitLog', key: 'log.ruins_found', style: 'relic' },
      ],
    },
    {
      id: 'ruins_back',
      labelKey: 'node.world_ruins.c_back',
      risk: 'neutral',
      effects: [{ type: 'gotoNode', nodeId: 'world.sandbox_hub' }],
    },
  ],
};

export default node;
