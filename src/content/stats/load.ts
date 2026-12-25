import type { StatDef } from '../../core/types';

const stat: StatDef = {
  id: 'load',
  nameKey: 'stat.load.name',
  shortKey: 'stat.load.short',
  descKey: 'stat.load.desc',
  min: 0,
  max: 30,
  initial: 4,
  polarity: 'negative',
  tone: 'warn',
  icon: 'scales',
  group: 'core',
  order: 4,
};

export default stat;
