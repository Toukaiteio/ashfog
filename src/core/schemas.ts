import { z } from 'zod';
import { EVENT_TYPES } from './types';
import type { Condition, Effect } from './types';
import { DEFAULT_PLAYER_GENDER, DEFAULT_PLAYER_NAME, HUD_MODULES, PLAYER_NAME_MAX_LENGTH, createLockedHudMap } from './defaults';
import { CodexStateSchema } from './glossary';
import { AchievementsStateSchema } from './achievements';

export const ToneSchema = z.enum(['neutral', 'safe', 'warn', 'danger', 'arcane']);
export const LogStyleSchema = z.enum(['narrative', 'system', 'safe', 'warn', 'danger', 'critical', 'relic']);
export const StatOpSchema = z.enum(['eq', 'neq', 'gt', 'gte', 'lt', 'lte']);

export const ConditionSchema: z.ZodType<Condition> = z.lazy(() =>
  z.union([
    z.object({ all: z.array(ConditionSchema).min(1) }),
    z.object({ any: z.array(ConditionSchema).min(1) }),
    z.object({ not: ConditionSchema }),
    z.object({ stat: z.string().min(1), op: StatOpSchema, value: z.number() }),
    z.object({ hasTag: z.string().min(1) }),
    z.object({ hasItem: z.string().min(1), count: z.number().int().positive().optional() }),
    z.object({ flag: z.string().min(1), equals: z.union([z.boolean(), z.number(), z.string()]) }),
    z.object({ npcAffection: z.string().min(1), op: StatOpSchema, value: z.number() }),
    z.object({ npcRomanceable: z.string().min(1), equals: z.boolean().optional() }),
    z.object({ npcStatus: z.string().min(1), equals: z.enum(['normal', 'missing', 'injured', 'dead', 'estranged']) }),
    z.object({ npcRemoved: z.string().min(1), equals: z.boolean().optional() }),
    z.object({ isCompanion: z.string().min(1), equals: z.boolean().optional() }),
    z.object({
      hasFlag: z.string().min(1),
      equals: z.union([z.boolean(), z.number(), z.string()]).optional(),
    }),
    z.object({ phase: z.enum(['prologue', 'world']) }),
    z.object({
      event: z.object({
        path: z.string().min(1),
        op: StatOpSchema,
        value: z.union([z.number(), z.string(), z.boolean()]),
      }),
    }),
  ]),
);

export const EffectSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('modifyStat'),
    target: z.string().min(1),
    delta: z.number().optional(),
    set: z.number().optional(),
    variance: z.number().int().nonnegative().optional(),
    reasonKey: z.string().optional(),
  }),
  z.object({ type: z.literal('addItem'), itemId: z.string().min(1), count: z.number().int().positive().optional() }),
  z.object({ type: z.literal('removeItem'), itemId: z.string().min(1), count: z.number().int().positive().optional() }),
  z.object({ type: z.literal('addTag'), tagId: z.string().min(1) }),
  z.object({ type: z.literal('removeTag'), tagId: z.string().min(1) }),
  z.object({ type: z.literal('advanceTime'), minutes: z.number().int().positive() }),
  z.object({
    type: z.literal('setFlag'),
    key: z.string().min(1),
    value: z.union([z.boolean(), z.number(), z.string()]),
    scope: z.enum(['player', 'world']).optional(),
  }),
  z.object({ type: z.literal('gotoNode'), nodeId: z.string().min(1) }),
  z.object({
    type: z.literal('emitLog'),
    key: z.string().min(1).optional(),
    keys: z.array(z.string().min(1)).min(1).optional(),
    style: LogStyleSchema.optional(),
    params: z.record(z.union([z.string(), z.number()])).optional(),
  }),
  z.object({
    type: z.literal('feedback'),
    kind: z.enum(['shake', 'flash', 'pop']),
    tone: ToneSchema.optional(),
  }),
  z.object({
    type: z.literal('modifyNpcAffection'),
    npcId: z.string().min(1),
    delta: z.number().optional(),
    set: z.number().optional(),
  }),
  z.object({ type: z.literal('setNpcMet'), npcId: z.string().min(1), met: z.boolean().optional() }),
  z.object({
    type: z.literal('setNpcStatus'),
    npcId: z.string().min(1),
    status: z.enum(['normal', 'missing', 'injured', 'dead', 'estranged']),
  }),
  z.object({ type: z.literal('setNpcCompanion'), npcId: z.string().min(1), isCompanion: z.boolean() }),
  z.object({ type: z.literal('removeNpcPermanently'), npcId: z.string().min(1) }),
  z.object({ type: z.literal('unlockAchievement'), id: z.string().min(1) }),
  z.object({ type: z.literal('setPlayerName'), name: z.string().min(1).max(PLAYER_NAME_MAX_LENGTH) }),
  z.object({ type: z.literal('unlockHudModules'), modules: z.array(z.enum(HUD_MODULES)).min(1) }),
  z.object({ type: z.literal('setObjective'), textKey: z.string().min(1) }),
  z.object({ type: z.literal('setTime'), minutes: z.number().int().nonnegative() }),
  z.object({ type: z.literal('useItem'), itemId: z.string().min(1), count: z.number().int().positive().optional() }),
  z.object({ type: z.literal('unlockGlossary'), entryId: z.string().min(1) }),
  z.object({ type: z.literal('unlockGlossaryStage'), entryId: z.string().min(1), stageId: z.string().min(1) }),
  z.object({ type: z.literal('blackout'), duration: z.number().int().positive().optional() }),
]).superRefine((e, ctx) => {
  if (e.type === 'modifyStat' && e.delta === undefined && e.set === undefined) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'modifyStat 需要 delta 或 set' });
  }
  if (e.type === 'modifyNpcAffection' && e.delta === undefined && e.set === undefined) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'modifyNpcAffection 需要 delta 或 set' });
  }
  if (e.type === 'emitLog' && !e.key && !e.keys) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'emitLog 需要 key 或 keys' });
  }
}) as z.ZodType<Effect>;

export const BadgeViewSchema = z.object({
  text: z.string(),
  tone: ToneSchema,
});

export const EventChoiceSchema = z.object({
  id: z.string().min(1),
  labelKey: z.string().min(1),
  condition: ConditionSchema.optional(),
  showWhenLocked: z.boolean().optional(),
  risk: ToneSchema.optional(),
  badges: z.array(BadgeViewSchema).optional(),
  hideEffectBadges: z.boolean().optional(),
  echoLog: z.boolean().optional(),
  warningKey: z.string().min(1).optional(),
  effects: z.array(EffectSchema),
});

const NodeInfoTagSchema = z.object({
  labelKey: z.string().min(1),
  keyKey: z.string().min(1).optional(),
  valueKey: z.string().min(1).optional(),
  cardLabelKey: z.string().min(1).optional(),
  cardValueKey: z.string().min(1).optional(),
  icon: z.string().min(1).optional(),
  tone: ToneSchema.optional(),
});

const NodeExitSchema = z.object({
  labelKey: z.string().min(1),
  onEnterEventId: z.string().min(1).optional(),
  richLabelKey: z.string().min(1).optional(),
  statusKey: z.string().min(1).optional(),
  targetNodeId: z.string().min(1).optional(),
  condition: ConditionSchema.optional(),
  lockedLabelKey: z.string().min(1).optional(),
});

const NodeWorldInfoSchema = z.object({
  locationKey: z.string().min(1),
  env: z.array(NodeInfoTagSchema),
  intel: z.array(NodeInfoTagSchema),
  objectives: z.array(z.string().min(1)),
  exits: z.array(NodeExitSchema),
});

const NodeNamingSchema = z.object({
  placeholderKey: z.string().min(1),
  confirmKey: z.string().min(1),
  nextNodeId: z.string().min(1),
  minLength: z.number().int().positive().optional(),
  maxLength: z.number().int().positive().max(PLAYER_NAME_MAX_LENGTH).optional(),
});

export const EventNodeSchema = z
  .object({
    id: z.string().min(1),
    guidanceKey: z.string().min(1).optional(),
    guidanceMobileKey: z.string().min(1).optional(),
    titleKey: z.string().min(1),
    phase: z.enum(['prologue', 'world']),
    world: NodeWorldInfoSchema.optional(),
    textKeys: z.array(z.string().min(1)).min(1),
    textVariants: z.array(z.object({ condition: ConditionSchema, textKeys: z.array(z.string().min(1)).min(1) })).optional(),
    conditionalText: z.array(z.object({ condition: ConditionSchema, key: z.string().min(1) })).optional(),
    choices: z.array(EventChoiceSchema),
    onEnterEffects: z.array(EffectSchema).optional(),
    naming: NodeNamingSchema.optional(),
    sandbox: z.boolean().optional(),
  })
  .superRefine((node, ctx) => {
    if (node.choices.length === 0 && !node.naming && !node.guidanceKey) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: '节点必须至少包含一个选项、命名交互或地图引导提示' });
    }
    if (node.naming) {
      const min = node.naming.minLength ?? 1;
      const max = node.naming.maxLength ?? PLAYER_NAME_MAX_LENGTH;
      if (min > max) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'naming.minLength 不能大于 maxLength' });
      }
    }
  });

export const StatDefSchema = z.object({
  id: z.string().min(1),
  nameKey: z.string().min(1),
  shortKey: z.string().min(1),
  descKey: z.string().min(1),
  min: z.number(),
  max: z.number(),
  initial: z.number(),
  polarity: z.enum(['positive', 'negative']),
  tone: ToneSchema,
  icon: z.string().min(1).optional(),
  group: z.enum(['core', 'survival']).optional(),
  order: z.number().int(),
});

export const ItemDefSchema = z.object({
  id: z.string().min(1),
  nameKey: z.string().min(1),
  descKey: z.string().min(1),
  kindKey: z.string().min(1).optional(),
  maxStack: z.number().int().positive(),
  weight: z.number().nonnegative(),
  tone: ToneSchema,
  slotTone: ToneSchema.optional(),
  icon: z.string().min(1).optional(),
  tags: z.array(z.string().min(1)).optional(),
  useEffects: z.array(EffectSchema).optional(),
});

export const TagDefSchema = z.object({
  id: z.string().min(1),
  nameKey: z.string().min(1),
  descKey: z.string().min(1),
  tone: ToneSchema,
  icon: z.string().min(1).optional(),
});

export const TriggerDefSchema = z.object({
  id: z.string().min(1),
  on: z.enum(EVENT_TYPES as unknown as [keyof import('./types').EventPayloadMap, ...Array<keyof import('./types').EventPayloadMap>]),
  npcId: z.string().min(1).optional(),
  condition: ConditionSchema.optional(),
  effects: z.array(EffectSchema).min(1),
  once: z.boolean().optional(),
  priority: z.number().optional(),
});

export const NpcDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  gender: z.enum(['male', 'female', 'other']),
  romanceable: z.boolean(),
  initialAffection: z.number().int().min(-50).max(100),
  descriptionKey: z.string().min(1),
  tags: z.array(z.string().min(1)).optional(),
});

export const NpcRuntimeStateSchema = z.object({
  id: z.string().min(1),
  met: z.boolean(),
  affection: z.number().int().min(-50).max(100),
  relationship: z.enum(['stranger', 'acquaintance', 'friend', 'close', 'partner', 'disliked']),
  isCompanion: z.boolean(),
  status: z.enum(['normal', 'missing', 'injured', 'dead', 'estranged']),
  permanentlyRemoved: z.boolean().optional(),
  flags: z.record(z.union([z.boolean(), z.number(), z.string()])),
});

const LogEntrySchema = z.object({
  id: z.string(),
  seq: z.number(),
  style: LogStyleSchema,
  key: z.string(),
  params: z.record(z.union([z.string(), z.number()])).optional(),
  text: z.string(),
  richText: z.string().optional(),
  beatStart: z.boolean().optional(),
  at: z.number(),
});

export const PlayerStateSchema = z.object({
  name: z.string().trim().min(1).max(PLAYER_NAME_MAX_LENGTH).default(DEFAULT_PLAYER_NAME),
  gender: z.enum(['male', 'female', 'other']).default(DEFAULT_PLAYER_GENDER),
  flags: z.record(z.union([z.boolean(), z.number(), z.string()])).default({}),
});

export const GameStateSchema = z.object({
  schemaVersion: z.number().int(),
  runId: z.string(),
  rngState: z.number().int(),
  phase: z.enum(['prologue', 'world']),
  locationId: z.string(),
  time: z.number(),
  player: PlayerStateSchema,
  unlockedHud: z.object({
  time: z.boolean().default(false),
  environment: z.boolean().default(false),
  objective: z.boolean().default(false),
  inventory: z.boolean().default(false),
  survival: z.boolean().default(false),
  vitals: z.boolean().default(false),
  npc: z.boolean().default(false),
  map: z.boolean().default(false)
  }).default(createLockedHudMap()),
  objectiveKey: z.string().min(1).nullable(),
  npcs: z.record(NpcRuntimeStateSchema),
  codex: CodexStateSchema.default({ entries: {} }),
  achievements: AchievementsStateSchema.default({}),
  stats: z.record(z.number()),
  inventory: z.record(z.number()),
  tags: z.array(z.string()),
  flags: z.record(z.union([z.boolean(), z.number(), z.string()])),
  triggeredOnce: z.array(z.string()),
  visitedNodes: z.array(z.string()),
  log: z.array(LogEntrySchema),
  logSeq: z.number(),
});

export const SaveEnvelopeSchema = z.object({
  schemaVersion: z.number().int().nonnegative(),
  slotId: z.string().min(1),
  savedAt: z.number(),
  label: z.string(),
  summary: z.object({
    locationId: z.string(),
    phase: z.enum(['prologue', 'world']),
    time: z.number(),
    corruption: z.number(),
    nodeTitleKey: z.string(),
  }),
  state: z.record(z.unknown()),
});

export const ScavengePoolDefSchema = z.object({
  id: z.string().min(1),
  entries: z.array(
    z.object({
      itemId: z.string().min(1),
      npcId: z.string().min(1).optional(),
      condition: ConditionSchema.optional(),
      weight: z.number().positive().optional(),
    }),
  ),
});

export type SaveEnvelopeParsed = z.infer<typeof SaveEnvelopeSchema>;
