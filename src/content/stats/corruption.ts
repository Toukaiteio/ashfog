import type { StatDef } from '../../core/types';

const stat: StatDef = {
  id: 'corruption',
  nameKey: 'stat.corruption.name',
  shortKey: 'stat.corruption.short',
  descKey: 'stat.corruption.desc',
  min: 0,
  max: 100,
  initial: 12,
  polarity: 'negative',
  tone: 'danger',
  icon: 'skull',
  group: 'core',
  order: 3,
};

export default stat;
