import type { CombatEnemyDef } from '../../core/combat';
export default { id: 'fog_cable_mite', nameKey: 'ai_roads.enemy.fog_cable_mite.name',
  maxHp: 22, minAtk: 3, maxAtk: 5, corruptionOnHit: 1, fogCreature: true,
  lootItemId: 'mat_wire', lootCount: 1, style: 'stalker', traitKeys: ['ai_roads.enemy.fog_cable_mite.trait'],
} satisfies CombatEnemyDef;
