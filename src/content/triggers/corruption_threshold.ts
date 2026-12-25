import type { TriggerDef } from '../../core/types';

const trigger: TriggerDef = {
  id: 'trigger.corruption_threshold',
  on: 'CORRUPTION_CHANGED',
  condition: {
    all: [
      { stat: 'corruption', op: 'gte', value: 40 },
      { not: { flag: 'fog_threshold_warned', equals: true } },
    ],
  },
  priority: -100,
  effects: [
    { type: 'setFlag', key: 'fog_threshold_warned', value: true, scope: 'world' },
    { type: 'emitLog', key: 'ui.log.trigger_corruption_40', style: 'critical' },
    { type: 'feedback', kind: 'shake' },
    { type: 'feedback', kind: 'flash', tone: 'danger' },
  ],
};

export default trigger;
