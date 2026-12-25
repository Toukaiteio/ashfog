import type { StatDef } from '../../core/types';

const stat: StatDef = {
  id: 'aether',
  nameKey: 'stat.aether.name',
  shortKey: 'stat.aether.short',
  descKey: 'stat.aether.desc',
  min: 0,
  max: 100,
  initial: 80,
  polarity: 'positive',
  tone: 'arcane',
  icon: 'sparkle',
  group: 'core',
  order: 2,
};

export default stat;
