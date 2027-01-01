import type { CombatEnemyDef } from '../../core/combat';
export default { id: 'fog_hollow_hound', nameKey: 'ai_roads.enemy.fog_hollow_hound.name',
  maxHp: 42, minAtk: 6, maxAtk: 9, corruptionOnHit: 2, fogCreature: true,
  lootItemId: 'mat_dust', lootCount: 2, style: 'stalker', traitKeys: ['ai_roads.enemy.fog_hollow_hound.trait'],
} satisfies CombatEnemyDef;
