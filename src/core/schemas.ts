import { z } from 'zod';
import { EVENT_TYPES } from './types';
import { PracticeSchema } from './systems/practice';
import { COURSE_IDS } from './systems/academics';
import { FESTIVAL_IDS } from './systems/festivals';
import { ENCOUNTER_AREAS } from './systems/regionalEncounterTypes';
import { CLIMATE_RULES } from './climate';
import type { Condition, Effect } from './types';
import { DEFAULT_PLAYER_GENDER, DEFAULT_PLAYER_NAME, HUD_MODULES, PLAYER_NAME_MAX_LENGTH, createLockedHudMap } from './defaults';
import { CodexStateSchema } from './glossary';
import { AchievementsStateSchema } from './achievements';
import { QuestsStateSchema } from './quests';
import { BuffsStateSchema } from './buffs';
import { RegionIntelMapSchema } from './exploration';
import { CombatStateSchema } from './combat';
import { JourneySchema, RoadStateSchema } from './systems/roadTypes';

export const ToneSchema = z.enum(['neutral', 'safe', 'warn', 'danger', 'arcane']);
export const LogStyleSchema = z.enum(['narrative', 'system', 'safe', 'warn', 'danger', 'critical', 'relic']);
export const StatOpSchema = z.enum(['eq', 'neq', 'gt', 'gte', 'lt', 'lte']);
const FestivalActivityRequestSchema = z.object({
  festivalId: z.enum(FESTIVAL_IDS), kind: z.enum(['celebrate', 'date']), npcId: z.string().min(1).optional(),
});

export const ConditionSchema: z.ZodType<Condition> = z.lazy(() =>
  z.union([
    z.object({ all: z.array(ConditionSchema).min(1) }),
    z.object({ any: z.array(ConditionSchema).min(1) }),
    z.object({ not: ConditionSchema }),
    z.object({ stat: z.string().min(1), op: StatOpSchema, value: z.number() }),
    z.object({ hasTag: z.string().min(1) }),
    z.object({ hasItem: z.string().min(1), count: z.number().int().positive().optional() }),
    z.object({ hasEquipped: z.string().min(1) }),
    z.object({
      timedObjective: z.string().min(1),
      status: z.enum(['active', 'completed']).optional(),
      completedBy: z.enum(['player', 'guarantee']).optional(),
    }),
    z.object({ flag: z.string().min(1), equals: z.union([z.boolean(), z.number(), z.string()]) }),
    z.object({ npcAffection: z.string().min(1), op: StatOpSchema, value: z.number() }),
    z.object({ npcAttitude: z.string().min(1), op: StatOpSchema, value: z.number() }),
    z.object({ npcRomanceable: z.string().min(1), equals: z.boolean().optional() }),
    z.object({ npcMet: z.string().min(1) }),
    z.object({ festivalToday: z.enum(FESTIVAL_IDS) }),
    z.object({ festivalActivity: FestivalActivityRequestSchema }),
    z.object({ regionalEncounter: z.object({ id: z.string().min(1), stage: z.enum(['offered', 'choice']), optionId: z.string().min(1).optional() }) }),
    z.object({ canBeginPartnership: z.string().min(1) }),
    z.object({ academicSession: z.object({ courseId: z.enum(COURSE_IDS), mode: z.enum(['lesson', 'study', 'exam']) }) }),
    z.object({ partner: z.string().min(1), exposed: z.boolean().optional() }),
    z.object({ npcStatus: z.string().min(1), equals: z.enum(['normal', 'missing', 'injured', 'dead', 'estranged', 'coma']) }),
    z.object({ npcAtLocation: z.string().min(1), locationId: z.string().min(1) }),
    z.object({ npcRemoved: z.string().min(1), equals: z.boolean().optional() }),
    z.object({ isCompanion: z.string().min(1), equals: z.boolean().optional() }),
    z.object({ knowsSpell: z.string().min(1) }),
    z.object({ regionExploration: z.object({ regionId: z.string().min(1), op: StatOpSchema, value: z.number() }) }),
    z.object({ cooldownReady: z.object({ key: z.string().min(1), minutes: z.number().nonnegative() }) }),
    z.object({ questStatus: z.object({ questId: z.string().min(1), equals: z.enum(['active', 'completed', 'failed']) }) }),
    z.object({ tidePhase: z.enum(['dawn', 'noon', 'dusk', 'night']) }),
    z.object({ dayLimitReady: z.string().min(1) }),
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

export const CgSceneDefSchema = z.object({
  id: z.string().min(1),
  titleKey: z.string().min(1),
  subtitleKey: z.string().min(1),
  imageSrc: z.string().min(1),
  altKey: z.string().min(1),
  dialogue: z.array(z.object({ speakerKey: z.string().min(1), textKey: z.string().min(1) })).min(1),
});

export const EffectSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('revealWallet') }),
  z.object({ type: z.literal('modifyMoney'), delta: z.number().int().safe() }),
  z.object({ type: z.literal('roadActivity'), action: z.enum(['search', 'challenge']), siteId: z.string() }),
  z.object({ type: z.literal('regionalEncounter'), id: z.string().min(1), action: z.enum(['open', 'ready', 'resolve', 'finish']), optionId: z.string().min(1).optional() }),
  FestivalActivityRequestSchema.extend({ type: z.literal('startFestivalActivity') }),
  z.object({ type: z.literal('finishFestivalActivity') }),
  z.object({ type: z.literal('beginPartnership'), npcId: z.string().min(1) }),
  z.object({ type: z.literal('academicSession'), courseId: z.enum(COURSE_IDS), mode: z.enum(['lesson', 'study', 'exam']) }),
  z.object({ type: z.literal('exposePartnership'), npcId: z.string().min(1) }),
  z.object({
    type: z.literal('modifyStat'),
    target: z.string().min(1),
    delta: z.number().optional(),
    set: z.number().optional(),
    variance: z.number().int().nonnegative().optional(),
    reasonKey: z.string().optional(),
    corruptionSettled: z.boolean().optional(),
  }),
  z.object({ type: z.literal('addItem'), itemId: z.string().min(1), count: z.number().int().positive().optional() }),
  z.object({ type: z.literal('removeItem'), itemId: z.string().min(1), count: z.number().int().positive().optional() }),
  z.object({ type: z.literal('addTag'), tagId: z.string().min(1) }),
  z.object({ type: z.literal('removeTag'), tagId: z.string().min(1) }),
  z.object({ type: z.literal('advanceTime'), minutes: z.number().int().positive(), exposure: z.object({ locationId: z.string().optional(), traveling: z.boolean().optional(), escorted: z.boolean().optional() }).optional() }),
  z.object({
    type: z.literal('setFlag'),
    key: z.string().min(1),
    value: z.union([z.boolean(), z.number(), z.string()]),
    scope: z.enum(['player', 'world']).optional(),
  }),
  z.object({
    type: z.literal('incrementFlag'),
    key: z.string().min(1),
    delta: z.number(),
    scope: z.enum(['player', 'world']).optional(),
  }),
  z.object({ type: z.literal('gotoNode'), nodeId: z.string().min(1) }),
  z.object({
    type: z.literal('emitLog'),
    key: z.string().min(1).optional(),
    keys: z.array(z.string().min(1)).min(1).optional(),
    conditionalKeys: z.array(z.object({ key: z.string().min(1), condition: ConditionSchema.optional() })).min(1).optional(),
    style: LogStyleSchema.optional(),
    params: z.record(z.union([z.string(), z.number()])).optional(),
    clearBefore: z.boolean().optional(),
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
    canDemote: z.boolean().optional(),
    source: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('modifyNpcAttitude'),
    npcId: z.string().min(1),
    delta: z.number().optional(),
    set: z.number().optional(),
    canDemote: z.boolean().optional(),
    source: z.string().min(1).optional(),
  }),
  z.object({
    type: z.literal('unlockNpcCap'),
    npcId: z.string().min(1),
    capId: z.enum(['cap_friend_60', 'cap_like_95', 'cap_above_70']),
  }),
  z.object({
    type: z.literal('attitudeCounter'),
    npcId: z.string().min(1),
    counter: z.string().min(1),
    delta: z.number().int().optional(),
    capId: z.enum(['cap_friend_60', 'cap_like_95', 'cap_above_70']).optional(),
    unlockLogKeys: z.array(z.string().min(1)).min(1).optional(),
    unlockLogStyle: LogStyleSchema.optional(),
  }),
  z.object({ type: z.literal('setNpcMet'), npcId: z.string().min(1), met: z.boolean().optional() }),
  z.object({
    type: z.literal('setNpcStatus'),
    npcId: z.string().min(1),
    status: z.enum(['normal', 'missing', 'injured', 'dead', 'estranged', 'coma']),
  }),
  z.object({ type: z.literal('setNpcCompanion'), npcId: z.string().min(1), isCompanion: z.boolean() }),
  z.object({ type: z.literal('removeNpcPermanently'), npcId: z.string().min(1) }),
  z.object({ type: z.literal('unlockAchievement'), id: z.string().min(1) }),
  z.object({ type: z.literal('unlockRecipe'), recipeId: z.string().min(1) }),
  z.object({ type: z.literal('startTimedObjective'), objectiveId: z.string().min(1) }),
  z.object({ type: z.literal('completeTimedObjective'), objectiveId: z.string().min(1), by: z.enum(['player', 'guarantee']).optional() }),
  z.object({ type: z.literal('autoEquipItem'), itemId: z.string().min(1) }),
  z.object({ type: z.literal('removeItemEverywhere'), itemId: z.string().min(1) }),
  z.object({ type: z.literal('acceptQuest'), questId: z.string().min(1) }),
  z.object({ type: z.literal('completeQuest'), questId: z.string().min(1) }),
  z.object({ type: z.literal('failQuest'), questId: z.string().min(1) }),
  z.object({ type: z.literal('addBuff'), buffId: z.string().min(1) }),
  z.object({ type: z.literal('removeBuff'), buffId: z.string().min(1) }),
  z.object({ type: z.literal('equipItem'), itemId: z.string().min(1) }),
  z.object({ type: z.literal('unequipItem'), slot: z.enum(['hand', 'backpack', 'outerwear', 'top', 'bottom', 'shoes', 'accessory']) }),
  z.object({ type: z.literal('grantNoahBag') }),
  z.object({ type: z.literal('setEquipmentDurability'), slot: z.enum(['hand', 'backpack', 'outerwear', 'top', 'bottom', 'shoes', 'accessory']), durability: z.number().min(0) }),
  z.object({ type: z.literal('sleepUntilMorning'), vigilMode: z.enum(['lit', 'dim', 'dark']).optional() }),
  z.object({ type: z.literal('modifyLampFuel'), hours: z.number() }),
  z.object({ type: z.literal('modifyNoahCorruption'), delta: z.number().optional(), set: z.number().optional() }),
  z.object({ type: z.literal('learnSpell'), spellId: z.string().min(1) }),
  z.object({ type: z.literal('practiceSpell'), spellId: z.string().min(1) }),
  z.object({
    type: z.literal('updateRegionIntel'),
    regionId: z.string().min(1),
    intelLevel: z.enum(['unknown', 'rumored', 'visited']).optional(),
    exploration: z.number().min(0).max(100).optional(),
    rumoredFog: z.enum(['low', 'mid', 'high']).optional(),
    noteKey: z.string().min(1).optional(),
  }),
  z.object({ type: z.literal('startCombat'), enemyId: z.string().min(1), initialDamage: z.number().optional(), distance: z.enum(['far', 'close']).optional(), poisePenalty: z.number().optional() }),
  z.object({ type: z.literal('setPlayerName'), name: z.string().min(1).max(PLAYER_NAME_MAX_LENGTH) }),
  z.object({ type: z.literal('unlockHudModules'), modules: z.array(z.enum(HUD_MODULES)).min(1) }),
  z.object({ type: z.literal('setObjective'), textKey: z.string().min(1) }),
  z.object({ type: z.literal('setTime'), minutes: z.number().int().nonnegative() }),
  z.object({ type: z.literal('useItem'), itemId: z.string().min(1), count: z.number().int().positive().optional() }),
  z.object({ type: z.literal('unlockGlossary'), entryId: z.string().min(1) }),
  z.object({ type: z.literal('unlockGlossaryStage'), entryId: z.string().min(1), stageId: z.string().min(1) }),
  z.object({ type: z.literal('blackout'), duration: z.number().int().positive().optional() }),
  z.object({ type: z.literal('showCg'), cgId: z.string().min(1) }),
  z.object({
    type: z.literal('peekMap'),
    nodeId: z.string().min(1),
    duration: z.number().int().positive().optional(),
    returnAfter: z.boolean().optional(),
  }),
  z.object({ type: z.literal('clearMapPeek') }),
]).superRefine((e, ctx) => {
  if (e.type === 'modifyStat' && e.delta === undefined && e.set === undefined) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'modifyStat 需要 delta 或 set' });
  }
  if ((e.type === 'modifyNpcAffection' || e.type === 'modifyNpcAttitude') && e.delta === undefined && e.set === undefined) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'modifyNpcAffection/modifyNpcAttitude 需要 delta 或 set' });
  }
  if (e.type === 'emitLog' && !e.key && !e.keys && !e.conditionalKeys) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'emitLog 需要 key、keys 或 conditionalKeys' });
  }
}) as z.ZodType<Effect>;

export const BadgeViewSchema = z.object({
  text: z.string(),
  tone: ToneSchema,
});

export const EventChoiceSchema: z.ZodType<import('./types').EventChoice> = z.lazy(() =>
  z.object({
    id: z.string().min(1),
    labelKey: z.string().min(1),
    npcId: z.string().min(1).optional(),
    npcIds: z.array(z.string().min(1)).optional(),
    advancesStory: z.boolean().optional(),
    condition: ConditionSchema.optional(),
    showWhenLocked: z.boolean().optional(),
    visibleWhen: ConditionSchema.optional(),
    risk: ToneSchema.optional(),
    badges: z.array(BadgeViewSchema).optional(),
    hideEffectBadges: z.boolean().optional(),
    echoLog: z.boolean().optional(),
    warningKey: z.string().min(1).optional(),
    warningInline: z.boolean().optional(),
    conditionalEffects: z.array(z.object({ condition: ConditionSchema, effects: z.array(EffectSchema) })).optional(),
    practice: z.enum(['brew', 'relay', 'survey', 'tower']).optional(),
    manaCost: z.number().int().positive().optional(),
    spellId: z.string().min(1).optional(),
    afterTextEffects: z.array(EffectSchema).optional(),
    mapAction: z.object({
      nodeId: z.string().min(1),
      labelKey: z.string().min(1),
      condition: ConditionSchema.optional(),
    }).optional(),
    openPanel: z.enum(['storage', 'barter', 'gift', 'bulletin', 'shop']).optional(),
    effects: z.array(EffectSchema),
  }),
);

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
  placeholderKey: z.string().min(1).optional(),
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
    bodyLogStyle: LogStyleSchema.optional(),
    world: NodeWorldInfoSchema.optional(),
    textKeys: z.array(z.string().min(1)).min(1),
    textVariants: z.array(z.object({ condition: ConditionSchema, textKeys: z.array(z.string().min(1)).min(1) })).optional(),
    conditionalText: z.array(z.object({ condition: ConditionSchema, key: z.string().min(1) })).optional(),
    choices: z.array(EventChoiceSchema),
    onEnterEffects: z.array(EffectSchema).optional(),
    textEffects: z.array(z.object({
      id: z.string().min(1), textKey: z.string().min(1), afterText: z.string().min(1), effects: z.array(EffectSchema).min(1),
    })).optional(),
    naming: NodeNamingSchema.optional(),
    hideWorldMap: z.boolean().optional(),
    mapScene: z.object({
      kind: z.enum(['scene', 'journey']),
      titleKey: z.string().min(1),
    }).optional(),
    mapChoicesOnly: z.boolean().optional(),
    mapRegion: z.enum(['poplar_town', 'oran_campus']).optional(),
    mapNodeId: z.string().min(1).optional(),
    mapEffect: z.enum(['none', 'eruption', 'ashfog']).optional(),
    mapEffectTrigger: z.object({ textKeys: z.array(z.string().min(1)).min(1), afterText: z.string().min(1) }).optional(),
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
  hidden: z.boolean().optional(),
  order: z.number().int(),
});

export const ItemDefSchema = z.object({
  id: z.string().min(1),
  nameKey: z.string().min(1),
  descKey: z.string().min(1),
  kindKey: z.string().min(1).optional(),
  maxStack: z.number().int().positive(),
  weight: z.number().nonnegative(),
  rarity: z.enum(['common', 'practical', 'rare', 'unique']),
  category: z.enum(['consumable', 'material', 'quest', 'gift', 'easter_egg', 'equipment']).optional(),
  giftConfig: z.object({
    enumerableTargets: z.array(z.string().min(1)),
    validTargets: z.array(z.string().min(1)),
    condition: ConditionSchema.optional(),
    conditionFailLogKey: z.string().min(1).optional(),
    conditionFailRules: z.array(z.object({
      condition: ConditionSchema.optional(),
      logKey: z.string().min(1).optional(),
      logKeys: z.array(z.string().min(1)).optional(),
    })).optional(),
    rejectReplies: z.record(
      z.string(),
      z.array(z.object({
        condition: ConditionSchema.optional(),
        logKey: z.string().min(1).optional(),
        logKeys: z.array(z.string().min(1)).optional(),
      })),
    ).optional(),
  }).optional(),
  slot: z.enum(['hand', 'backpack', 'outerwear', 'top', 'bottom', 'shoes', 'accessory']).optional(),
  durability: z.number().nonnegative().optional(),
  maxDurability: z.number().nonnegative().optional(),
  stats: z.object({
    defense: z.number().optional(),
    antiCorruptionRate: z.number().optional(),
    attack: z.number().optional(),
    extraSlots: z.number().int().nonnegative().optional(),
    innerWeightReduction: z.number().min(0).max(1).optional(),
    corruptionGrowthModifier: z.number().optional(),
    manaRegenPerMinute: z.number().optional(),
    luck: z.number().optional(),
  }).optional(),
  clothing: z.object({
    covers: z.array(z.enum(['torso', 'legs', 'feet'])),
    insulation: z.number().finite().min(0).max(2),
  }).optional(),
  tone: ToneSchema,
  slotTone: ToneSchema.optional(),
  icon: z.string().min(1).optional(),
  tags: z.array(z.string().min(1)).optional(),
  useEffects: z.array(EffectSchema).optional(),
  inspectAction: z.object({
    labelKey: z.string().min(1),
    logKey: z.string().min(1).optional(),
    effects: z.array(EffectSchema).optional(),
  }).optional(),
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

const NpcScheduleSlotSchema = z.object({
  start: z.string().min(1),
  end: z.string().min(1),
  locationId: z.string().min(1),
  activity: z.string().min(1).optional(),
});

const NpcScheduleRuleSchema = z.object({
  id: z.string().min(1).optional(),
  when: ConditionSchema.optional(),
  slots: z.array(NpcScheduleSlotSchema).min(1),
});

const NpcScheduleSchema = z.object({
  sleepTime: z.string().min(1),
  wakeTime: z.string().min(1),
  priorities: z.array(NpcScheduleRuleSchema).optional(),
  slots: z.array(NpcScheduleSlotSchema).min(1),
});

export const NpcDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  gender: z.enum(['male', 'female', 'other']),
  romanceable: z.boolean(),
  initialAffection: z.number().int().min(-50).max(100).optional(),
  noAttitude: z.boolean().optional(),
  schedule: NpcScheduleSchema.optional(),
  descriptionKey: z.string().min(1),
  tags: z.array(z.string().min(1)).optional(),
});

export const NpcRuntimeStateSchema = z.object({
  id: z.string().min(1),
  met: z.boolean(),
  attitude: z.number().min(0).max(100).optional(),
  attitudeStage: z.enum(['friend', 'above_friend', 'like', 'adore']).optional(),
  unlockedCaps: z.record(z.boolean()).optional(),
  affection: z.number().min(-50).max(100),
  relationship: z.enum([
    'friend',
    'above_friend',
    'like',
    'adore',
    'stranger',
    'acquaintance',
    'close',
    'partner',
    'disliked',
  ]),
  isCompanion: z.boolean(),
  status: z.enum(['normal', 'missing', 'injured', 'dead', 'estranged', 'coma']),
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
  luck: z.number().optional(),
});

export const TimedObjectiveDefSchema = z.object({
  id: z.string().min(1),
  titleKey: z.string().min(1),
  durationMinutes: z.number().int().positive(),
  guaranteeLeadMinutes: z.number().int().nonnegative().optional(),
  guaranteeEffects: z.array(EffectSchema).optional(),
  completeEffects: z.array(EffectSchema).optional(),
});

export const TimedObjectiveStateSchema = z.object({
  id: z.string().min(1),
  status: z.enum(['active', 'completed', 'failed']),
  startedAt: z.number(),
  deadlineAt: z.number(),
  guaranteeAt: z.number().optional(),
  completedAt: z.number().optional(),
  completedBy: z.enum(['player', 'guarantee']).optional(),
});

export const GameStateSchema = z.object({
  wallet: z.object({ balance: z.number().int().safe().nonnegative(), revealed: z.boolean() }).optional(),
  journey: JourneySchema.optional(),
  roads: RoadStateSchema.optional(),
  schemaVersion: z.number().int(),
  runId: z.string(),
  rngState: z.number().int(),
  phase: z.enum(['prologue', 'world']),
  locationId: z.string(),
  time: z.number(),
  climate: z.object({
    seed: z.number().int().min(0).max(0xffffffff),
    bodyTemperatureC: z.number().finite().min(CLIMATE_RULES.minTemperatureC).max(CLIMATE_RULES.normalTemperatureC),
  }),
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
  pendingChoiceText: z.object({ nodeId: z.string(), choiceId: z.string() }).optional(),
  objectiveKey: z.string().min(1).nullable(),
  npcs: z.record(NpcRuntimeStateSchema),
  partnerships: z.object({
    partners: z.record(z.object({ since: z.number().nonnegative(), exposed: z.boolean() })),
    betrayed: z.array(z.string()),
    cooldownUntil: z.number().nonnegative(),
    scandals: z.number().int().nonnegative(),
  }).optional(),
  festivals: z.object({
    noticed: z.array(z.string()),
    events: z.record(z.object({
      celebratedAt: z.number().nonnegative().optional(),
      date: z.object({ npcId: z.string().min(1), startedAt: z.number().nonnegative() }).optional(),
    })),
    pending: FestivalActivityRequestSchema.extend({
      key: z.string().min(1), startedAt: z.number().nonnegative(), wasPartner: z.boolean(),
    }).optional(),
  }).optional(),
  regionalEncounters: z.object({
    rngState: z.number().int().min(0).max(0xffffffff), lastCheckAt: z.number().nonnegative(),
    day: z.number().int().nonnegative(), dailyCount: z.number().int().nonnegative(),
    areaDays: z.record(z.enum(ENCOUNTER_AREAS), z.number().int().nonnegative()),
    records: z.record(z.object({ seen: z.number().int().nonnegative(), lastSeenAt: z.number().nonnegative(),
      completedAt: z.number().nonnegative().optional(), optionId: z.string().min(1).optional() })),
    active: z.object({ id: z.string().min(1), nodeId: z.string().min(1), offeredAt: z.number().nonnegative(),
      stage: z.enum(['offered', 'intro', 'choice', 'result']), optionId: z.string().min(1).optional() }).optional(),
  }).optional(),
  codex: CodexStateSchema.default({ entries: {} }),
  achievements: AchievementsStateSchema.default({}),
  quests: QuestsStateSchema.default({}),
  timedObjectives: z.record(z.string(), TimedObjectiveStateSchema).default({}),
  buffs: BuffsStateSchema.default([]),
  partyMembers: z.array(z.string()).default([]),
  dormLampFuelHours: z.number().min(0).default(72),
  noahCorruption: z.number().min(0).max(100).default(0),
  storage: z.record(z.number()).default({}),
  storagePositions: z.record(z.number()).default({}),
  questItems: z.record(z.number()).default({}),
  pendingLoot: z.array(z.object({ itemId: z.string().min(1), count: z.number().positive() })).default([]),
  practice: PracticeSchema.optional(),
  learnedSpells: z.array(z.string()).default([]),
  regionIntel: RegionIntelMapSchema.default({}),
  combat: CombatStateSchema.nullable().default(null),
  archetypeSlots: z
    .object({ actives: z.array(z.string()), passive: z.string() })
    .default({ actives: ['micro_bolt', ''], passive: '' }),
  spellMastery: z.record(z.number().finite().min(0).max(100)).optional(),
  npcDynamic: z
    .object({
      lastRefreshDay: z.number(),
      linaDemandIds: z.array(z.string()),
      linaOfferIds: z.array(z.string()),
      bulletinDay: z.number().optional(),
      bulletinNotes: z.array(z.object({
        id: z.string(), text: z.string(),
        // 只在读取旧数据时接受并剥离已停用的撤离通知。
        kind: z.enum(['barter', 'info', 'evac']),
        costItem: z.string().optional(), costCount: z.number().optional(),
        gainItem: z.string().optional(), gainCount: z.number().optional(),
        done: z.boolean().optional(),
      })).transform(notes => notes.flatMap(note => note.kind === 'evac' ? [] : [{ ...note, kind: note.kind }])).optional(),
    })
    .default({ lastRefreshDay: 0, linaDemandIds: [], linaOfferIds: [] }),
  enemyAnalysis: z.record(z.string(), z.object({ enemyId: z.string(), encounters: z.number(), defeats: z.number(), clueCount: z.number() })).default({}),
  loreFragments: z.array(z.string()).default([]),
  vigilLight: z.enum(['lit', 'dim', 'dark']).nullable().default(null),
  playerTraits: z.array(z.string()).optional(),
  regionRewards50: z.array(z.string()).optional(),
  stats: z.record(z.number()),
  inventory: z.record(z.number()),
  equipment: z.record(z.object({
    itemId: z.string().min(1),
    durability: z.number().min(0),
    maxDurability: z.number().min(1),
    contents: z.record(z.number()).optional(),
  })).default({}),
  bagContents: z.record(z.number()).default({}),
  inventoryStacks: z.array(z.object({ itemId: z.string().min(1), count: z.number().positive() })).optional(),
  bagStacks: z.array(z.object({ itemId: z.string().min(1), count: z.number().positive() })).optional(),
  storageSlots: z.array(z.object({ itemId: z.string().min(1), count: z.number().positive() }).nullable()).optional(),
  partyPockets: z.record(z.string(), z.array(z.object({ itemId: z.string().min(1), count: z.number().positive() }))).default({}),
  noahDressGiftedDay: z.number().optional(),
  noahDeepTalkCount: z.number().int().min(0).optional(),
  noahCoopSurviveCount: z.number().int().min(0).optional(),
  tags: z.array(z.string()),
  flags: z.record(z.union([z.boolean(), z.number(), z.string()])),
  triggeredOnce: z.array(z.string()),
  visitedNodes: z.array(z.string()),
  revealedMapNodes: z.array(z.string()).optional(),
  log: z.array(LogEntrySchema),
  logSeq: z.number(),
  storyReading: z.object({
    nodeId: z.string().min(1),
    entryId: z.string().min(1),
    startEntryId: z.string().min(1).optional(),
    visibleChars: z.number().int().nonnegative(),
    mapEffectTriggered: z.boolean(),
  }).optional(),
});

export const SaveEnvelopeSchema = z.object({
  schemaVersion: z.number().int().nonnegative(),
  versionTag: z.string().min(1),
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
