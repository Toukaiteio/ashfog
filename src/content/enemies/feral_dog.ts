import type { CombatEnemyDef } from '../../core/combat';

const enemy: CombatEnemyDef = {
  id: 'feral_dog',
  nameKey: 'explore.enemies.feral_dog.name',
  maxHp: 32,
  minAtk: 5,
  maxAtk: 7,
  corruptionOnHit: 2,
  fogCreature: true,
  lootItemId: 'stone_shard',
  lootCount: 1,
  traitKeys: ['explore.enemies.feral_dog.trait', 'explore.enemies.feral_dog.trait2'],
};

export default enemy;
