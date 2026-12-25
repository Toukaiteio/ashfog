import type { StatDef } from '../../core/types';

const stat: StatDef = {
  id: 'hp',
  nameKey: 'stat.hp.name',
  shortKey: 'stat.hp.short',
  descKey: 'stat.hp.desc',
  min: 0,
  max: 100,
  initial: 100,
  polarity: 'positive',
  tone: 'danger',
  icon: 'heartbeat',
  group: 'core',
  order: 1,
};

export default stat;
