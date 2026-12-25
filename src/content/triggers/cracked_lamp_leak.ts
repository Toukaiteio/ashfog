import type { TriggerDef } from '../../core/types';

/**
 * [裂纹提灯] 的负面向被动：每次推进时间（探索/跋涉）时，裂隙渗漏以太。
 * 正向收益（雾中显影遗物）由 world_sandbox.ts 中 hasTag 条件分支选项体现。
 */
const trigger: TriggerDef = {
  id: 'trigger.cracked_lamp_leak',
  on: 'TIME_ADVANCED',
  condition: {
    all: [{ hasTag: 'cracked_lamp' }, { phase: 'world' }],
  },
  priority: -10,
  effects: [
    { type: 'modifyStat', target: 'aether', delta: -3 },
    { type: 'emitLog', key: 'stat.tag.cracked_lamp.leak', style: 'warn' },
  ],
};

export default trigger;
