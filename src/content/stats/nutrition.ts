import type { StatDef } from '../../core/types';

const stat: StatDef = {
  id: 'nutrition',
  nameKey: 'stat.nutrition.name',
  shortKey: 'stat.nutrition.short',
  descKey: 'stat.nutrition.desc',
  min: 0,
  max: 100,
  initial: 90,
  polarity: 'positive',
  tone: 'safe',
  icon: 'leaf',
  group: 'survival',
  order: 7,
};

export default stat;
