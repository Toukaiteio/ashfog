import type { StatDef } from '../../core/types';

const stat: StatDef = {
  id: 'luck',
  nameKey: 'stat.luck.name',
  shortKey: 'stat.luck.short',
  descKey: 'stat.luck.desc',
  min: 0,
  max: 999,
  initial: 0,
  polarity: 'positive',
  tone: 'neutral',
  icon: 'diamond',
  hidden: true,
  order: 99,
};

export default stat;
