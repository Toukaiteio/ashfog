import type { TriggerDef } from '../../core/types';

const trigger: TriggerDef = {
  id: 'trigger.corruption_recover',
  on: 'CORRUPTION_CHANGED',
  condition: {
    all: [
      { stat: 'corruption', op: 'lte', value: 20 },
      { flag: 'fog_threshold_warned', equals: true },
    ],
  },
  priority: -100,
  effects: [
    { type: 'setFlag', key: 'fog_threshold_warned', value: false, scope: 'world' },
    { type: 'emitLog', key: 'ui.log.trigger_corruption_recover', style: 'safe' },
  ],
};

export default trigger;
