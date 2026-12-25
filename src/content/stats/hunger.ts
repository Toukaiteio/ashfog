import type { StatDef } from '../../core/types';

const stat: StatDef = {
  id: 'hunger',
  nameKey: 'stat.hunger.name',
  shortKey: 'stat.hunger.short',
  descKey: 'stat.hunger.desc',
  min: 0,
  max: 100,
  initial: 85,
  polarity: 'positive',
  tone: 'warn',
  icon: 'bowl-food',
  group: 'survival',
  order: 5,
};

export default stat;
