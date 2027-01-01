import type { CombatEnemyDef } from '../../core/combat';
export default { id: 'fog_spore_spitter', nameKey: 'ai_roads.enemy.fog_spore_spitter.name',
  maxHp: 38, minAtk: 5, maxAtk: 8, corruptionOnHit: 3, fogCreature: true,
  lootItemId: 'mat_dust', lootCount: 3, style: 'spitter', traitKeys: ['ai_roads.enemy.fog_spore_spitter.trait'],
} satisfies CombatEnemyDef;
