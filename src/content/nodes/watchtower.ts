import type { EventNode } from '../../core/types';

const node: EventNode = {
  id: 'world.watchtower',
  titleKey: 'node.world_tower.title',
  phase: 'world',
  world: {
    locationKey: 'loc.watchtower',
    env: [
      { labelKey: 'env.fog_mid', keyKey: 'env.key.fog', valueKey: 'env.val.fog_mid', icon: 'cloud-fog', tone: 'warn' },
      { labelKey: 'env.wind', keyKey: 'env.key.wind', valueKey: 'env.val.wind', icon: 'wind', tone: 'neutral' },
    ],
    intel: [
      { labelKey: 'intel.safety_mid', keyKey: 'intel.key.safety', valueKey: 'intel.val.mid', cardLabelKey: 'intel.card.safety', cardValueKey: 'intel.val.mid', tone: 'warn' },
      { labelKey: 'intel.scavenge_low', keyKey: 'intel.key.scavenge', valueKey: 'intel.val.scavenge_low', cardLabelKey: 'intel.card.scavenge', cardValueKey: 'intel.val.scavenge_low', tone: 'neutral' },
      { labelKey: 'intel.ward_low', keyKey: 'intel.key.ward', valueKey: 'intel.val.ward_low', cardLabelKey: 'intel.card.ward', cardValueKey: 'intel.cardval.ward_low', tone: 'warn' },
    ],
    objectives: ['obj.rest_and_scout'],
    exits: [
      { labelKey: 'exit.wasteland', targetNodeId: 'world.sandbox_hub' },
      { labelKey: 'exit.ruins', targetNodeId: 'world.fog_ruins' },
    ],
  },
  textKeys: ['node.world_tower.p1'],
  choices: [
    {
      id: 'tower_rest',
      labelKey: 'node.world_tower.c_rest',
      risk: 'safe',
      effects: [
        { type: 'advanceTime', minutes: 20 },
        { type: 'modifyStat', target: 'hp', delta: 8 },
        { type: 'modifyStat', target: 'corruption', delta: -5 },
        { type: 'emitLog', key: 'log.tower_rest', style: 'safe' },
      ],
    },
    {
      id: 'tower_to_wasteland',
      labelKey: 'node.world_tower.c_back',
      risk: 'neutral',
      effects: [{ type: 'gotoNode', nodeId: 'world.sandbox_hub' }],
    },
  ],
};

export default node;
