import type { EventNode } from '../../core/types';

const node: EventNode = {
  id: 'world.watchtower',
  titleKey: 'wasteland.node.world_tower.title',
  phase: 'world',
  world: {
    locationKey: 'world.loc.watchtower',
    env: [
      { labelKey: 'world.env.fog_mid', keyKey: 'world.env.key.fog', valueKey: 'world.env.val.fog_mid', icon: 'cloud-fog', tone: 'warn' },
      { labelKey: 'world.env.wind', keyKey: 'world.env.key.wind', valueKey: 'world.env.val.wind', icon: 'wind', tone: 'neutral' },
    ],
    intel: [
      { labelKey: 'world.intel.safety_mid', keyKey: 'world.intel.key.safety', valueKey: 'world.intel.val.mid', cardLabelKey: 'world.intel.card.safety', cardValueKey: 'world.intel.val.mid', tone: 'warn' },
      { labelKey: 'world.intel.scavenge_low', keyKey: 'world.intel.key.scavenge', valueKey: 'world.intel.val.scavenge_low', cardLabelKey: 'world.intel.card.scavenge', cardValueKey: 'world.intel.val.scavenge_low', tone: 'neutral' },
      { labelKey: 'world.intel.ward_low', keyKey: 'world.intel.key.ward', valueKey: 'world.intel.val.ward_low', cardLabelKey: 'world.intel.card.ward', cardValueKey: 'world.intel.cardval.ward_low', tone: 'warn' },
    ],
    objectives: ['world.obj.rest_and_scout'],
    exits: [
      { labelKey: 'world.exit.wasteland', targetNodeId: 'world.sandbox_hub' },
      { labelKey: 'world.exit.ruins', targetNodeId: 'world.fog_ruins' },
    ],
  },
  textKeys: ['wasteland.node.world_tower.p1'],
  choices: [
    {
      id: 'tower_rest',
      labelKey: 'wasteland.node.world_tower.c_rest',
      risk: 'safe',
      effects: [
        { type: 'advanceTime', minutes: 20 },
        { type: 'modifyStat', target: 'hp', delta: 8 },
        { type: 'modifyStat', target: 'corruption', delta: -5 },
        { type: 'emitLog', key: 'wasteland.log.tower_rest', style: 'safe' },
      ],
    },
    {
      id: 'tower_to_wasteland',
      labelKey: 'wasteland.node.world_tower.c_back',
      risk: 'neutral',
      effects: [{ type: 'gotoNode', nodeId: 'world.sandbox_hub' }],
    },
  ],
};

export default node;
