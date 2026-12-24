import { z } from 'zod';
import { EVENT_TYPES } from './types';
import type { Condition, Effect } from './types';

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
  }),
  z.object({ type: z.literal('gotoNode'), nodeId: z.string().min(1) }),
  z.object({
    type: z.literal('emitLog'),
    key: z.string().min(1),
    style: LogStyleSchema.optional(),
    params: z.record(z.union([z.string(), z.number()])).optional(),
  }),
  z.object({
    type: z.literal('feedback'),
    kind: z.enum(['shake', 'flash', 'pop']),
    tone: ToneSchema.optional(),
  }),
]).superRefine((e, ctx) => {
  if (e.type === 'modifyStat' && e.delta === undefined && e.set === undefined) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'modifyStat 需要 delta 或 set' });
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

export const EventNodeSchema = z.object({
  id: z.string().min(1),
  titleKey: z.string().min(1),
  phase: z.enum(['prologue', 'world']),
  world: NodeWorldInfoSchema.optional(),
  textKeys: z.array(z.string().min(1)).min(1),
  conditionalText: z.array(z.object({ condition: ConditionSchema, key: z.string().min(1) })).optional(),
  choices: z.array(EventChoiceSchema).min(1),
  sandbox: z.boolean().optional(),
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
  condition: ConditionSchema.optional(),
  effects: z.array(EffectSchema).min(1),
  once: z.boolean().optional(),
  priority: z.number().optional(),
});

const LogEntrySchema = z.object({
  id: z.string(),
  seq: z.number(),
  style: LogStyleSchema,
  key: z.string(),
  params: z.record(z.union([z.string(), z.number()])).optional(),
  text: z.string(),
  at: z.number(),
});

export const GameStateSchema = z.object({
  schemaVersion: z.number().int(),
  runId: z.string(),
  rngState: z.number().int(),
  phase: z.enum(['prologue', 'world']),
  locationId: z.string(),
  time: z.number(),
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

export type SaveEnvelopeParsed = z.infer<typeof SaveEnvelopeSchema>;
