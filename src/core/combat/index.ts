import { z } from 'zod';
import type { ContentRegistry } from '../Registry';
import type { RNG } from '../RNG';
import type { GameState } from '../types';
import { applyColdDamage } from '../climate';
import { ARCHETYPE_SPELLS, equippedArchetypes, MICRO_BOLT_COST } from '../systems/config';
import { analysisLevel } from '../systems/npcEco';
import { attribute, payableSpellMp, spellPower } from '../systems/progression';

export type CombatActionType = 'attack' | 'spell' | 'defend' | 'item' | 'retreat';

export interface CombatEnemyDef {
  id: string;
  nameKey: string;
  maxHp: number;
  minAtk: number;
  maxAtk: number;
  /** 每次攻击附带的污染值增加 */
  corruptionOnHit?: number;
  /** 雾蚀生物标记（受到针对雾蚀的法术额外伤害） */
  fogCreature?: boolean;
  lootItemId?: string;
  lootCount?: number;
  traitKeys: string[];
}

/** 敌方意图类型：常规攻击 / 蓄力重击 / 拉近距离 / 失衡（无法行动） */
export type CombatIntentKind = 'attack' | 'charge' | 'approach' | 'staggered';

export interface CombatIntent {
  kind: CombatIntentKind;
  /** 展示名（如 扑咬 / 狂暴猛扑 / 低伏逼近），已 i18n 化的纯文本 */
  label: string;
  /** 预计伤害（攻击/蓄力类，已含室外夜间加成，尚未减伤） */
  damage?: number;
  /** 附带雾蚀污染提示 */
  corruption?: number;
  /** 蓄力回合计数（charge 意图在第 chargeTurns 回合结束时释放） */
  chargeTurns?: number;
}

export interface CombatState {
  enemyId: string;
  nameKey: string;
  hp: number;
  maxHp: number;
  minAtk: number;
  maxAtk: number;
  corruptionOnHit: number;
  fogCreature: boolean;
  traitKeys: string[];
  lootItemId?: string;
  lootCount: number;
  defending: boolean;
  round: number;
  originNodeId: string;
  /** 战报消息 i18n 片段（纯文本，避免污染持久化复杂结构） */
  log: string[];
  /** 本回合公开的敌方意图 */
  intent: CombatIntent | null;
  /** 两档距离：far 拉开 / close 贴身 */
  distance: 'far' | 'close';
  /** 破绽（当前剩余格数） */
  poise: number;
  /** 破绽上限 */
  maxPoise: number;
  /** 蓄力进度（intent.kind === 'charge' 时 >0） */
  chargeProgress: number;
  /** 敌方是否处于失衡（跳过行动，受伤 +30%，可 100% 无损撤退） */
  staggered: boolean;
  /** 失衡回合是否已被消耗（用于控制 1 回合后恢复满破绽） */
  staggerConsumed: boolean;
  /** 回合雾蚀计数（每满 fogCounterMax 触发环境雾蚀） */
  fogCounter: number;
  /** 雾蚀触发阈值（仅室外入夜时缩短） */
  fogCounterMax: number;
  /** 诺亚援护冷却（0 = 就绪；无同行时为 -1） */
  noahSupportCooldown: number;
  /** 本场战斗是否已触发诺亚态度被动保护 */
  noahPassiveUsed: boolean;
  /** 本场战斗是否使用过 [掩护诺亚]（计入合作计数） */
  noahCovered: boolean;
  /** 本场战斗诺亚是否提供过主动援护 */
  noahSupported: boolean;
  /** 玩家本回合是否处于贴身施法状态（供敌人反击判定） */
  lastActionWasRiskyCast: boolean;
  /** 光耀护幕：本回合减伤并降低受击污染 */
  wardActive?: boolean;
}

export const CombatIntentSchema = z.object({
  kind: z.enum(['attack', 'charge', 'approach', 'staggered']),
  label: z.string().min(1),
  damage: z.number().optional(),
  corruption: z.number().optional(),
  chargeTurns: z.number().optional(),
});

export const CombatStateSchema = z.object({
  enemyId: z.string().min(1),
  nameKey: z.string().min(1),
  hp: z.number(),
  maxHp: z.number(),
  minAtk: z.number(),
  maxAtk: z.number(),
  corruptionOnHit: z.number(),
  fogCreature: z.boolean(),
  traitKeys: z.array(z.string()),
  lootItemId: z.string().optional(),
  lootCount: z.number(),
  defending: z.boolean(),
  round: z.number(),
  originNodeId: z.string(),
  log: z.array(z.string()),
  intent: CombatIntentSchema.nullable(),
  distance: z.enum(['far', 'close']),
  poise: z.number(),
  maxPoise: z.number(),
  chargeProgress: z.number(),
  staggered: z.boolean(),
  staggerConsumed: z.boolean(),
  fogCounter: z.number(),
  fogCounterMax: z.number(),
  noahSupportCooldown: z.number(),
  noahPassiveUsed: z.boolean(),
  noahCovered: z.boolean(),
  noahSupported: z.boolean(),
  lastActionWasRiskyCast: z.boolean(),
  wardActive: z.boolean().optional(),
});

export const SPELL_IDS = {
  glimmerBolt: 'glimmer_bolt',
  glimmerScout: 'glimmer_scout',
} as const;

export const COMBAT_SPELLS = {
  glimmer_bolt: {
    id: 'glimmer_bolt',
    nameKey: 'explore.spells.glimmer_bolt',
    manaCost: MICRO_BOLT_COST,
    minDamage: 16,
    maxDamage: 20,
    bonusVsFogCreature: 4,
  },
} as const;

/** 预览只计算边界；实际出手才消耗一次随机数。 */
function damageRange(s: GameState, c: CombatState, min: number, max: number, bonus: number, staggered = c.staggered) {
  const analysis = analysisLevel(s.enemyAnalysis[c.enemyId]) >= 3 ? 1.12 : 1;
  const damage = (base: number) => {
    const value = Math.round((base + bonus) * analysis);
    return applyColdDamage(s, staggered ? Math.round(value * (1 + STAGGER_DAMAGE_BONUS)) : value);
  };
  return { min: damage(min), max: damage(max), roll: (rng: RNG) => damage(rng.int(min, max)) };
}

export function defendedDamage(s: GameState, damage: number): number {
  return damage > 0 ? Math.max(1, damage - attribute(s, 'body')) : 0;
}

export function combatAttack(s: GameState, c: CombatState, reg: ContentRegistry) {
  const id = s.equipment?.hand?.itemId ?? '';
  const item = id ? reg.items.tryGet(id) : undefined;
  const attack = item?.stats?.attack ?? 0;
  const extra = attack > 3 ? Math.floor(attack / 2) : 0;
  const [min, max] = id === 'glimmer_staff' ? [17, 22] : id === 'reinforced_stick' ? [14, 18]
    : id === 'wooden_stick' ? [11, 14] : [8 + extra, 11 + extra];
  const polearm = item?.tags?.includes('knockback') || ['wooden_stick', 'reinforced_stick', 'glimmer_staff'].includes(id);
  return {
    damage: damageRange(s, c, min, max, attribute(s, 'body')),
    knockback: polearm && c.distance === 'close' && !c.staggered,
    clearFog: item?.tags?.includes('glimmer_weapon'),
  };
}

/** 普通战斗、卡牌战斗及命令校验使用相同的槽位顺序和施法条件。 */
export function combatSpells(s: GameState, c: CombatState) {
  return equippedArchetypes(s).actives.filter(Boolean).map((id) => {
    const spell = ARCHETYPE_SPELLS.find((def) => def.id === id)!;
    const cost = payableSpellMp(s, spell.mpCost);
    const ward = id === 'radiant_ward';
    const pulse = id === 'dispel_pulse';
    const risky = !ward && c.distance === 'close' && !c.staggered;
    const bolt = COMBAT_SPELLS.glimmer_bolt;
    const bonus = spellPower(s);
    // 微光先破绽再结算伤害，震荡则先造成伤害再削减破绽。
    const damage = ward || risky ? null : pulse ? damageRange(s, c, 10, 14, bonus)
      : damageRange(s, c, bolt.minDamage, bolt.maxDamage, bonus + (c.fogCreature ? bolt.bonusVsFogCreature : 0),
          c.staggered || (c.fogCreature && c.poise <= 1));
    return {
      ...spell, cost, damage, risky,
      disabled: (s.stats.aether ?? 0) < cost,
      interrupts: Boolean(damage && c.intent?.kind === 'charge' && (pulse || (c.fogCreature && c.chargeProgress > 0))),
      poiseLoss: !damage || c.staggered ? 0 : pulse ? 2 : c.fogCreature ? 1 : 0,
    };
  });
}

/** 雾蚀压迫：每满 N 回合触发一次环境雾蚀（仅室外入夜时缩短阈值） */
export const FOG_COUNTER_MAX_DEFAULT = 4;
export const FOG_COUNTER_MAX_NIGHT = 3;
/** 失衡期间伤害加成（+30%） */
export const STAGGER_DAMAGE_BONUS = 0.3;
/** 诺亚援护冷却回合数 */
export const NOAH_SUPPORT_COOLDOWN = 3;
/** 诺亚态度被动触发阈值（朋友之上及更高阶段） */
export const NOAH_PASSIVE_STAGES: readonly string[] = ['above_friend', 'like', 'adore'];
/** 生命低于该百分比时触发诺亚被动 */
export const NOAH_PASSIVE_HP_RATIO = 0.3;
/** 完好外套吸收比例与耐久扣除 */
export const COAT_ABSORB_RATIO = 0.5;
export const COAT_ABSORB_DURABILITY_COST = 3;
/** 外套破损判定阈值（耐久 <= 25 视为破损） */
export const COAT_BROKEN_THRESHOLD = 25;
export type {
  CombatPresentationAction,
  CombatPresentationSnapshot,
  CombatPresentationStep,
  CombatPresentationSequence,
} from './presentation';
export * from './CombatController';
