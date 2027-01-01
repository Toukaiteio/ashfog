import type { CombatEnemyDef } from '../../core/combat';
export default { id: 'fog_masonry_beast', nameKey: 'ai_roads.enemy.fog_masonry_beast.name',
  maxHp: 84, minAtk: 9, maxAtk: 13, corruptionOnHit: 3, fogCreature: true,
  lootItemId: 'pure_crystal', lootCount: 1, style: 'brute', traitKeys: ['ai_roads.enemy.fog_masonry_beast.trait'],
} satisfies CombatEnemyDef;
