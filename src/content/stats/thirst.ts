import type { StatDef } from '../../core/types';

const stat: StatDef = {
  id: 'thirst',
  nameKey: 'stat.thirst.name',
  shortKey: 'stat.thirst.short',
  descKey: 'stat.thirst.desc',
  min: 0,
  max: 100,
  initial: 85,
  polarity: 'positive',
  tone: 'arcane',
  icon: 'drop',
  group: 'survival',
  order: 6,
};

export default stat;
