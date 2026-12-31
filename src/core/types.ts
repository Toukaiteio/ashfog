/**
 * 核心领域类型定义（纯类型 + Zod 校验 schema 在 schemas.ts）。
 * 本文件不依赖任何 UI 框架或 content 目录。
 */

import type { NpcRuntimeState, NpcStatus } from './npc/types';
import type { HudModule } from './defaults';
import type { CodexState } from './glossary';
import type { QuestProgress, QuestStatus, QuestUpdateAction } from './quests';
import type { ActiveBuff } from './buffs';
import type { RegionIntelState } from './exploration';
import type { CombatPresentationAction, CombatPresentationSequence, CombatPresentationSnapshot, CombatState } from './combat';
import type { LocationCardProgress } from './exploration/cards';
import type { AttitudeCapId } from './relationship/AttitudeSystem';

export type ToneColor = 'neutral' | 'safe' | 'warn' | 'danger' | 'arcane';

export type LogStyle = 'narrative' | 'system' | 'safe' | 'warn' | 'danger' | 'critical' | 'relic';

export interface LogEntry {
  id: string;
  seq: number;
  style: LogStyle;
  key: string;
  params?: Record<string, string | number>;
  /** 去掉行内标记后的纯文本（不含 [[ ]] 符号），用于统计、检索与旧逻辑 */
  text: string;
  /** 含 RichText 行内标记的原文（仅在含标记时写入），打字机与富文本渲染器读取此字段 */
  richText?: string;
  /** 同一次选项交互节拍的首段标记：仅在组首段上方留出略大段距，视觉区隔交互节拍 */
  beatStart?: boolean;
  at: number;
}

/** 带正文演出的场景阅读位置；存档时从表现层采样，不随每个字刷新世界状态。 */
export interface StoryReadingProgress {
  nodeId: string;
  entryId: string;
  visibleChars: number;
  mapEffectTriggered: boolean;
}

export type StatOp = 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte';

export type Condition =
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition }
  | { stat: string; op: StatOp; value: number }
  | { hasTag: string }
  | { hasItem: string; count?: number }
  | { hasEquipped: string }
  | { timedObjective: string; status?: 'active' | 'completed'; completedBy?: 'player' | 'guarantee' }
  | { flag: string; equals: boolean | number | string }
  | { npcAffection: string; op: StatOp; value: number }
  | { npcAttitude: string; op: StatOp; value: number }
  | { npcRomanceable: string; equals?: boolean }
  | { npcStatus: string; equals: NpcStatus }
  | { npcAtLocation: string; locationId: string }
  | { npcRemoved: string; equals?: boolean }
  | { isCompanion: string; equals?: boolean }
  | { knowsSpell: string }
  | { regionExploration: { regionId: string; op: StatOp; value: number } }
  | { cooldownReady: { key: string; minutes: number } }
  | { questStatus: { questId: string; equals: QuestStatus } }
  | { tidePhase: 'dawn' | 'noon' | 'dusk' | 'night' }
  | { dayLimitReady: string }
  | { hasFlag: string; equals?: FlagValue }
  | { phase: 'prologue' | 'world' }
  | { event: { path: string; op: StatOp; value: number | string | boolean } };

export interface CgSceneDef {
  id: string;
  titleKey: string;
  subtitleKey: string;
  imageSrc: string;
  altKey: string;
  dialogue: readonly { speakerKey: string; textKey: string }[];
}

export type Effect =
  | { type: 'modifyStat'; target: string; delta?: number; set?: number; variance?: number; reasonKey?: string }
  | { type: 'addItem'; itemId: string; count?: number }
  | { type: 'removeItem'; itemId: string; count?: number }
  | { type: 'addTag'; tagId: string }
  | { type: 'removeTag'; tagId: string }
  | { type: 'advanceTime'; minutes: number }
  | { type: 'setFlag'; key: string; value: boolean | number | string; scope?: 'player' | 'world' }
  | { type: 'incrementFlag'; key: string; delta: number; scope?: 'player' | 'world' }
  | { type: 'gotoNode'; nodeId: string }
  | {
      type: 'emitLog';
      key?: string;
      keys?: string[];
      conditionalKeys?: Array<{ key: string; condition?: Condition }>;
      style?: LogStyle;
      params?: Record<string, string | number>;
      clearBefore?: boolean;
    }
  | { type: 'feedback'; kind: 'shake' | 'flash' | 'pop'; tone?: ToneColor }
  | { type: 'modifyNpcAffection'; npcId: string; delta?: number; set?: number; canDemote?: boolean; source?: string }
  | { type: 'modifyNpcAttitude'; npcId: string; delta?: number; set?: number; canDemote?: boolean; source?: string }
  | { type: 'unlockNpcCap'; npcId: string; capId: AttitudeCapId }
  | {
      type: 'attitudeCounter';
      npcId: string;
      counter: string;
      delta?: number;
      capId?: AttitudeCapId;
      unlockLogKeys?: string[];
      unlockLogStyle?: LogStyle;
    }
  | { type: 'setNpcMet'; npcId: string; met?: boolean }
  | { type: 'setNpcStatus'; npcId: string; status: NpcStatus }
  | { type: 'setNpcCompanion'; npcId: string; isCompanion: boolean }
  | { type: 'removeNpcPermanently'; npcId: string }
  | { type: 'unlockAchievement'; id: string }
  | { type: 'unlockRecipe'; recipeId: string }
  | { type: 'startTimedObjective'; objectiveId: string }
  | { type: 'completeTimedObjective'; objectiveId: string; by?: 'player' | 'guarantee' }
  | { type: 'autoEquipItem'; itemId: string }
  | { type: 'removeItemEverywhere'; itemId: string }
  | { type: 'acceptQuest'; questId: string }
  | { type: 'completeQuest'; questId: string }
  | { type: 'failQuest'; questId: string }
  | { type: 'addBuff'; buffId: string }
  | { type: 'equipItem'; itemId: string }
  | { type: 'unequipItem'; slot: EquipSlot }
  | { type: 'grantNoahBag' }
  | { type: 'setEquipmentDurability'; slot: EquipSlot; durability: number }
  | { type: 'sleepUntilMorning'; vigilMode?: 'lit' | 'dim' | 'dark' }
  | { type: 'removeBuff'; buffId: string }
  | { type: 'modifyLampFuel'; hours: number }
  | { type: 'modifyNoahCorruption'; delta?: number; set?: number }
  | { type: 'learnSpell'; spellId: string }
  | { type: 'updateRegionIntel'; regionId: string; intelLevel?: 'unknown' | 'rumored' | 'visited'; exploration?: number; rumoredFog?: 'low' | 'mid' | 'high'; noteKey?: string }
  | { type: 'startCombat'; enemyId: string; initialDamage?: number }
  | { type: 'exploreOutskirts' }
  | { type: 'setPlayerName'; name: string }
  | { type: 'unlockHudModules'; modules: HudModule[] }
  | { type: 'setObjective'; textKey: string }
  | { type: 'setTime'; minutes: number }
  | { type: 'useItem'; itemId: string; count?: number }
  | { type: 'unlockGlossary'; entryId: string }
  | { type: 'unlockGlossaryStage'; entryId: string; stageId: string }
  | { type: 'blackout'; duration?: number }
  | { type: 'showCg'; cgId: string }
  | { type: 'peekMap'; nodeId: string; duration?: number; returnAfter?: boolean }
  | { type: 'clearMapPeek' };

export interface BadgeView {
  text: string;
  tone: ToneColor;
}

export interface EventChoice {
  id: string;
  labelKey: string;
  /** 选项涉及的相关人物 NPC id（主人物）；渲染层会在选项上标注人物名 */
  npcId?: string;
  /** 选项涉及多位相关人物时追加标注 */
  npcIds?: string[];
  /** 会推动剧情发展（场景跳转 / 不可逆分支决策）：渲染层在选项右侧追加箭头装饰 */
  advancesStory?: boolean;
  condition?: Condition;
  /** 条件不满足时是否仍以禁用态显示（显示“需要：xxx”标签） */
  showWhenLocked?: boolean;
  /** 选项额外风险提示等级 */
  risk?: ToneColor;
  /** 手动追加的展示标签（自动标签由效果/条件推导） */
  badges?: BadgeView[];
  /** 为 true 时不渲染由效果自动推导的标签（用于“……”等纯叙事选项） */
  hideEffectBadges?: boolean;
  /** 默认 true 记录「你选择了…」系统日志；轻量互动设为 false 只保留效果产生的日志 */
  echoLog?: boolean;
  /** 可选：重大影响警告标签文案 key（扁平暗锈红样式展示在选项按钮内） */
  warningKey?: string;
  /** 可选：在条件分支中执行的效果（纯数据驱动，避免拆成多个同文案选项） */
  conditionalEffects?: Array<{ condition: Condition; effects: Effect[] }>;
  /** 在本次选项的正文全部显示后生效，避免逐字播放时提前透露信息。 */
  afterTextEffects?: Effect[];
  /** 完成实作才结算选项；耗魔在展示与执行时按当前队伍和专注计算。 */
  practice?: import('./systems/practice').PracticeKind;
  manaCost?: number;
  /** 绑定地图地点的行动，仍由 CHOOSE 结算。多个行动在同一点时取首个可用项。 */
  mapAction?: { nodeId: string; labelKey: string; condition?: Condition };
  /** 可选：点击后由 UI 打开对应功能面板（storage 储物箱 / barter 以物易物 / gift 赠礼 / bulletin 公告栏） */
  openPanel?: 'storage' | 'barter' | 'gift' | 'bulletin';
  effects: Effect[];
}

export interface NodeConditionalText {
  condition: Condition;
  key: string;
}

export interface NodeTextVariant {
  condition: Condition;
  textKeys: string[];
}

export interface NodeInfoTag {
  labelKey: string;
  /** 左右两端对齐时使用的键名与键值（缺省时回退为 labelKey 单串文本） */
  keyKey?: string;
  valueKey?: string;
  /** 右栏指标卡短标签与短数值（缺省时回退 keyKey/valueKey） */
  cardLabelKey?: string;
  cardValueKey?: string;
  /** 顶部环境状态图标 key（Phosphor 图标名，由 UI Icon 组件映射） */
  icon?: string;
  tone?: ToneColor;
}

export interface NodeExit {
  labelKey: string;
  /** 点击通行节点时派发的剧情事件/节点标识（如 map_central_plaza -> prologue_day2_disaster） */
  onEnterEventId?: string;
  /** 可选：带语义标记的出口名文案 key（纯文本须与 labelKey 完全一致） */
  richLabelKey?: string;
  statusKey?: string;
  targetNodeId?: string;
  condition?: Condition;
  lockedLabelKey?: string;
  /** 可选：未实装区域点击占位文案 key（配置后出口可点击，仅追加该提示日志不跳转） */
  placeholderKey?: string;
}

export interface NodeWorldInfo {
  locationKey: string;
  env: NodeInfoTag[];
  intel: NodeInfoTag[];
  objectives: string[];
  exits: NodeExit[];
}

export interface NodeNaming {
  placeholderKey: string;
  confirmKey: string;
  nextNodeId: string;
  minLength?: number;
  maxLength?: number;
}

export interface EventNode {
  id: string;
  /** 节点无常规选项但允许纯叙事或地图触发时，正文下方显示的次级灰提示 key */
  guidanceKey?: string;
  /** 移动端对应的地图引导提示 key（缺省回退 guidanceKey） */
  guidanceMobileKey?: string;
  titleKey: string;
  phase: 'prologue' | 'world';
  /** 可选：节点正文日志样式（缺省 prologue 为 narrative、world 为 system） */
  bodyLogStyle?: LogStyle;
  world?: NodeWorldInfo;
  textKeys: string[];
  /** 条件正文分支：首个 condition 命中的分支完整替代 textKeys 作为本节点开场正文 */
  textVariants?: NodeTextVariant[];
  conditionalText?: NodeConditionalText[];
  choices: EventChoice[];
  /** 进入节点时自动执行的效果（如 setNpcMet / advanceTime） */
  onEnterEffects?: Effect[];
  /** 行内命名交互：存在时在选项区原地渲染输入行，提交后进入 nextNodeId */
  naming?: NodeNaming;
  hideWorldMap?: boolean;
  /** 保留地图定位，只开放当前剧情选项所绑定的地点。 */
  mapChoicesOnly?: boolean;
  mapRegion?: 'poplar_town' | 'oran_campus';
  mapNodeId?: string;
  mapEffect?: 'none' | 'eruption' | 'ashfog';
  /** 表现层等正文实际显示到指定文字后才播放 mapEffect，不按日志入队时间触发。 */
  mapEffectTrigger?: { textKeys: string[]; afterText: string };
  sandbox?: boolean;
}

export interface StatDef {
  id: string;
  nameKey: string;
  shortKey: string;
  descKey: string;
  min: number;
  max: number;
  initial: number;
  /** positive: 越高越好（生命/以太）；negative: 越高越危险（侵蚀度） */
  polarity: 'positive' | 'negative';
  tone: ToneColor;
  /** 属性图标 key（Phosphor 图标名） */
  icon?: string;
  /** 属性分组：core 为核心 2×2 网格，survival 为生存 3 列指标（缺省 core） */
  group?: 'core' | 'survival';
  /** 隐藏属性：参与数值计算但不显示在界面属性面板中 */
  hidden?: boolean;
  order: number;
}

export type ItemRarity = 'common' | 'practical' | 'rare' | 'unique';

export type EquipSlot = 'hand' | 'backpack' | 'outerwear' | 'top' | 'bottom' | 'shoes' | 'accessory';

export type ThermalBodyArea = 'torso' | 'legs' | 'feet';

export interface ClothingProfile {
  covers: ThermalBodyArea[];
  insulation: number;
}

export interface ClimateState {
  seed: number;
  bodyTemperatureC: number;
}

export interface EquipmentStats {
  defense?: number;
  antiCorruptionRate?: number;
  attack?: number;
  extraSlots?: number;
  innerWeightReduction?: number;
  /** 污染增长修正（-0.5 表示污染增长 -50%） */
  corruptionGrowthModifier?: number;
  /** 污染产生的负面影响修正（-0.8 表示污染影响 -80%） */
  corruptionImpactModifier?: number;
  /** 魔力自然恢复附加值（每分钟） */
  manaRegenPerMinute?: number;
  /** 幸运值加成 */
  luck?: number;
}

export interface EquippedItemState {
  itemId: string;
  durability: number;
  maxDurability: number;
  /** 诺亚的包等容器型装备附带：包内物品计数 */
  contents?: Record<string, number>;
}

export interface GiftRejectionRule {
  /** 匹配条件（按顺序求值，首条命中生效；省略表示默认回复） */
  condition?: Condition;
  /** 拒绝回复文案 i18n key（单段） */
  logKey?: string;
  /** 拒绝回复文案 i18n keys（多段） */
  logKeys?: string[];
}

export interface GiftConfig {
  /** 可枚举对象（会出现在赠送选择列表中的 NPC id，点击可触发专属交互/拒绝反馈） */
  enumerableTargets: string[];
  /** 可赠送对象（满足条件时真正完成赠送并消耗道具的目标 NPC id） */
  validTargets: string[];
  /** 赠送条件（如好感度阈值；不满足时不消耗道具） */
  condition?: Condition;
  /** 不满足赠送条件时的默认提示文案 key */
  conditionFailLogKey?: string;
  /** 不满足赠送条件时的分级回复规则（按顺序匹配，首条命中生效） */
  conditionFailRules?: GiftRejectionRule[];
  /** 非目标角色的专属拒绝回复（按 NPC id 索引，数组按顺序匹配） */
  rejectReplies?: Record<string, GiftRejectionRule[]>;
}

export interface ItemDef {
  id: string;
  nameKey: string;
  descKey: string;
  kindKey?: string;
  maxStack: number;
  weight: number;
  tone: ToneColor;
  /** 背包槽位左侧分类色条（缺省回退 neutral 浅灰） */
  slotTone?: ToneColor;
  /** 物品图标 key（Phosphor 图标名） */
  icon?: string;
  /** 分类/用途标签（如 giftable 表示可作为礼物赠送） */
  tags?: string[];
  /** 稀有度（所有物品必填） */
  rarity: ItemRarity;
  /** 物品大类：equipment 表示可装备到对应槽位，gift/easter_egg 表示彩蛋礼物 */
  category?: 'consumable' | 'material' | 'quest' | 'gift' | 'easter_egg' | 'equipment';
  /** 礼物赠送规则配置（分离可枚举对象、可赠送对象、条件与拒绝回复） */
  giftConfig?: GiftConfig;
  /** 装备槽位与基础耐久（仅 category === 'equipment' 时有效） */
  slot?: EquipSlot;
  durability?: number;
  maxDurability?: number;
  stats?: EquipmentStats;
  /** 体表遮蔽与保暖：只在穿戴时生效，破损不移除遮蔽。 */
  clothing?: ClothingProfile;
  /** 声明式使用效果：在背包点击即可触发（纯数据驱动） */
  useEffects?: Effect[];
  /** 可选：检视互动（在背包物品详情中点击「查看 / 闻一下」触发，不消耗物品） */
  inspectAction?: {
    labelKey: string;
    logKey?: string;
    effects?: Effect[];
  };
}

export interface TagDef {
  id: string;
  nameKey: string;
  descKey: string;
  tone: ToneColor;
  /** 状态图标 key（Phosphor 图标名，数据层仅存字符串） */
  icon?: string;
}

export type EventPayloadMap = {
  GAME_STARTED: { isNew: boolean };
  TIME_ADVANCED: { delta: number; total: number };
  STAT_CHANGED: { stat: string; before: number; after: number; delta: number };
  CORRUPTION_CHANGED: { before: number; after: number; delta: number };
  ITEM_ADDED: { itemId: string; count: number };
  LOOT_OVERFLOW: { items: ItemStack[] };
  ITEM_REMOVED: { itemId: string; count: number };
  TAG_ADDED: { tagId: string };
  TAG_REMOVED: { tagId: string };
  NODE_ENTERED: { nodeId: string; previousId?: string };
  CHOICE_SELECTED: { nodeId: string; choiceId: string; risk?: ToneColor };
  TEXT_RENDER_REQUEST: { entry: LogEntry };
  TRIGGER_FIRED: { triggerId: string; event: string };
  LOG_APPENDED: { entry: LogEntry };
  LOG_CLEARED: Record<string, never>;
  SAVE_COMPLETED: { slotId: string };
  LOAD_COMPLETED: { slotId: string };
  FEEDBACK_SHAKE: { target?: string };
  FEEDBACK_FLASH: { tone: ToneColor; target?: string };
  FEEDBACK_POP: Record<string, never>;
  HUD_MODULES_UNLOCKED: { modules: HudModule[] };
  MAP_NODE_TRAVEL: { eventId: string; targetNodeId: string };
  CODEX_UPDATED: { entryId: string; isNew: boolean; stageId?: string };
  CODEX_READ: { entryId: string };
  ACHIEVEMENT_UNLOCKED: { achievementId: string; hidden: boolean };
  QUEST_UPDATED: { questId: string; action: QuestUpdateAction };
  TIMED_OBJECTIVE_UPDATED: { objectiveId: string; action: 'accepted' | 'completed' };
  BUFFS_UPDATED: Record<string, never>;
  LAMP_FUEL_CHANGED: { hours: number };
  NOAH_CORRUPTION_CHANGED: { value: number; delta: number };
  NOAH_READY_TO_WAKE: Record<string, never>;
  NOAH_WOKE_UP: Record<string, never>;
  COMBAT_STARTED: { enemyId: string };
  COMBAT_ENDED: { result: 'victory' | 'retreat' | 'defeat' };
  CARD_TOGGLED: { cardId: string };
  CARD_REVEALED: { cardId: string };
  MAGIC_CAST: Record<string, never>;
  COMBAT_TURN: { round: number; log: string[] };
  COMBAT_FEEDBACK: { shake?: 'enemy' | 'player'; float?: string; sound?: 'combat_hit' | 'magic_cast' | 'toast_unlock' };
  COMBAT_PRESENTATION_STARTED: { id: number; action: CombatPresentationAction; before: CombatPresentationSnapshot };
  COMBAT_PRESENTATION_READY: CombatPresentationSequence;
  COMBAT_PRESENTATION_CANCELLED: { id: number };
  COMBAT_PLAYBACK_CHANGED: { active: boolean; cancelled?: boolean };
  COMBAT_PLAYBACK_CUE: { sounds: Array<'combat_hit' | 'magic_cast' | 'toast_unlock'> };
  EXPLORE_CARD_RESOLVED: { cardId: string; choiceId: string };
  EXPLORE_CARD_ADVANCED: Record<string, never>;
  EXPLORE_RETREAT: { regionId: string };
  CRAFT_COMPLETED: { recipeId: string; coatRestored: boolean };
  RECIPE_UNLOCKED: { recipeId: string };
  LORE_FRAGMENT_GAINED: { fragmentId: string };
  EXPLORE_CARD_ADVANCE: Record<string, never>;
  CAMPUS_ACTION: { label: string; summary: string };
  REGION_INTEL_UPDATED: { regionId: string };
  CINEMATIC_BLACKOUT: { duration: number };
  CG_REQUESTED: { cgId: string };
  MAP_PEEK_REQUESTED: { nodeId: string; duration?: number; returnAfter?: boolean };
  MAP_PEEK_CLEARED: Record<string, never>;
  UI_TOAST: { textKey: string };
  NPC_ECO_CHANGED: Record<string, unknown>;
  BARTER_VIEW_REFRESH: Record<string, unknown>;
  EVAC_STAGE_CHANGED: { stage: number };
  EXILE_STARTED: Record<string, unknown>;
  SLEPT_WITH_VIGIL: { mode: string; prevTime: number };
};

export type EventType = keyof EventPayloadMap;

export const EVENT_TYPES: EventType[] = [
  'GAME_STARTED',
  'TIME_ADVANCED',
  'STAT_CHANGED',
  'CORRUPTION_CHANGED',
  'ITEM_ADDED',
  'LOOT_OVERFLOW',
  'ITEM_REMOVED',
  'TAG_ADDED',
  'TAG_REMOVED',
  'NODE_ENTERED',
  'CHOICE_SELECTED',
  'TEXT_RENDER_REQUEST',
  'TRIGGER_FIRED',
  'LOG_APPENDED',
  'LOG_CLEARED',
  'SAVE_COMPLETED',
  'LOAD_COMPLETED',
  'FEEDBACK_SHAKE',
  'FEEDBACK_FLASH',
  'FEEDBACK_POP',
  'HUD_MODULES_UNLOCKED',
  'MAP_NODE_TRAVEL',
  'CODEX_UPDATED',
  'CODEX_READ',
  'ACHIEVEMENT_UNLOCKED',
  'QUEST_UPDATED',
  'TIMED_OBJECTIVE_UPDATED',
  'BUFFS_UPDATED',
  'LAMP_FUEL_CHANGED',
  'NOAH_CORRUPTION_CHANGED',
  'NOAH_READY_TO_WAKE',
  'NOAH_WOKE_UP',
  'COMBAT_STARTED',
  'COMBAT_ENDED',
  'CARD_TOGGLED',
  'CARD_REVEALED',
  'MAGIC_CAST',
  'COMBAT_TURN',
  'COMBAT_FEEDBACK',
  'COMBAT_PRESENTATION_STARTED',
  'COMBAT_PRESENTATION_READY',
  'COMBAT_PRESENTATION_CANCELLED',
  'COMBAT_PLAYBACK_CHANGED',
  'COMBAT_PLAYBACK_CUE',
  'EXPLORE_CARD_RESOLVED',
  'EXPLORE_CARD_ADVANCED',
  'EXPLORE_RETREAT',
  'CRAFT_COMPLETED',
  'RECIPE_UNLOCKED',
  'LORE_FRAGMENT_GAINED',
  'REGION_INTEL_UPDATED',
  'CINEMATIC_BLACKOUT',
  'CG_REQUESTED',
  'MAP_PEEK_REQUESTED',
  'MAP_PEEK_CLEARED',
  'UI_TOAST', 'NPC_ECO_CHANGED', 'EVAC_STAGE_CHANGED', 'EXILE_STARTED', 'SLEPT_WITH_VIGIL', 'BARTER_VIEW_REFRESH',
];

export interface TriggerDef {
  id: string;
  on: EventType;
  /** 可选：关联 NPC；该 NPC 永久离场后本触发器永久跳过 */
  npcId?: string;
  condition?: Condition;
  effects: Effect[];
  once?: boolean;
  priority?: number;
}

export type FlagValue = boolean | number | string;

export type Gender = 'male' | 'female' | 'other';

export interface TimedObjectiveDef {
  id: string;
  titleKey: string;
  /** 限时总时长（游戏内分钟） */
  durationMinutes: number;
  /** 结束前多少分钟自动触发保底完成 */
  guaranteeLeadMinutes?: number;
  /** 保底触发时先执行的效果（如保底完成剧情文本） */
  guaranteeEffects?: Effect[];
  /** 目标完成（主动或保底）时统一执行的效果 */
  completeEffects?: Effect[];
}

export interface TimedObjectiveState {
  id: string;
  status: 'active' | 'completed' | 'failed';
  startedAt: number;
  deadlineAt: number;
  guaranteeAt?: number;
  completedAt?: number;
  completedBy?: 'player' | 'guarantee';
}

export interface PlayerState {
  /** 主角名字；支持 i18n 的 {playerName} 占位符自动注入 */
  name: string;
  gender: Gender;
  /** 预留剧情事件与特殊互动标记位 */
  flags: Record<string, FlagValue>;
  /** 派生隐藏属性：基础幸运值 + 装备/饰品幸运加成 */
  luck?: number;
}

export interface ItemStack {
  itemId: string;
  count: number;
}

export type PartyPocketContainerId = `party:${string}`;
export type ItemContainerId = 'inventory' | 'bag' | 'storage' | PartyPocketContainerId;

export interface GameState {
  schemaVersion: number;
  runId: string;
  rngState: number;
  phase: 'prologue' | 'world';
  locationId: string;
  time: number;
  /** 独立气候种子与连续体温；天气、气温和受寒效果由此派生。 */
  climate: ClimateState;
  player: PlayerState;
  /** 模块级 HUD 解锁状态：某模块为 true 时对应 HUD 模块平滑滑入 */
  unlockedHud: Record<HudModule, boolean>;
  practice?: import('./systems/practice').PracticeState;
  /** 逐字播放期间只记录来源，读档后仍由节点定义提供效果。 */
  pendingChoiceText?: { nodeId: string; choiceId: string };
  /** 当前目标文案 key（支持运行期 setObjective 动态更新） */
  objectiveKey: string | null;
  /** NPC 运行时状态，按 NPC id 索引 */
  npcs: Record<string, NpcRuntimeState>;
  /** JRPG 分阶段图鉴解锁进度（跨存档持久化） */
  codex: CodexState;
  /** 已解锁成就：achievementId -> 解锁时间（游戏内分钟数） */
  achievements: Record<string, { unlockedAt: number }>;
  /** 任务进度：questId -> { status, acceptedAt, completedAt? } */
  quests: Record<string, QuestProgress>;
  /** 限时目标：objectiveId -> 进行/完成状态与截止时间 */
  timedObjectives?: Record<string, TimedObjectiveState>;
  /** 当前激活的 Buff 列表 */
  buffs: ActiveBuff[];
  /** 当前探索编队成员 NPC id 列表 */
  partyMembers?: string[];
  /** 宿舍楼魔石灯剩余续航小时数 */
  dormLampFuelHours: number;
  /** 诺亚体内灰雾污染（0~100） */
  noahCorruption: number;
  /** 宿舍储物箱物品（40 格容量） */
  storage: Record<string, number>;
  /** 储物箱格位顺序：itemId -> 0..39 格位索引（用户拖拽到哪就放哪，不自动排序） */
  storagePositions?: Record<string, number>;
  /** 纯任务物品隐藏无限容器（不占主背包/诺亚的包格数） */
  questItems?: Record<string, number>;
  /** 容器满格时的待处理溢出物品 */
  pendingLoot?: ItemStack[];
  /** 已学魔法 ID 列表 */
  learnedSpells: string[];
  /** 各区域情报与探索度 */
  regionIntel: Record<string, RegionIntelState>;
  /** 当前回合制战斗状态（null 表示非战斗状态） */
  combat: CombatState | null;
  /** 地点卡片探索进度（卡片 id -> 状态） */
  locationCards: Record<string, LocationCardProgress>;
  /** 野外单卡事件流卡堆状态（进入野外区域时生成，离开清空） */
  exploreDeck: import('./exploration/ExploreDeckEngine').ExploreDeckState | null;
  /** 双层级事件卡堆（批次A架构） */
  exploreDeckV2: import('./systems/deckEngineV2').ExploreDeckStateV2 | null;
  /** 轻构筑：2 主动术式槽 + 1 被动技巧槽（随身，不绑宿舍） */
  archetypeSlots: { actives: string[]; passive: string };
  /** 三位 NPC 动态生态状态 */
  npcDynamic: import('./systems/config').NpcDynamicState;
  /** 图鉴：魔物解析计数 */
  enemyAnalysis: Record<string, import('./systems/config').EnemyAnalysisEntry>;
  /** 图鉴：灾变残页持有（flag 计数或直接持有 fragmentId 集合） */
  loreFragments: string[];
  /** 守夜档位（入夜休息前选择：lit / dim / dark） */
  vigilLight: 'lit' | 'dim' | 'dark' | null;
  /** 探索度 100% 解锁的随身特质（跨房间永久保留） */
  playerTraits?: import('./systems/config').TraitId[];
  /** 累计探索趟数（cooldownRuns 冷却参考） */
  exploreRunCount?: number;
  /** 卡片 -> 上次出现趟数 */
  exploreCardCooldowns?: Record<string, number>;
  /** 已发放 50% 补给的区域 */
  regionRewards50?: string[];
  /** 结界衰减与撤离阶段：0 日常 1 征兆 2 通知说明 3 打包整备 4 离楼 5 暴露 6 分流 7 失散 8 流亡 */
  evacStep?: number;
  evacOmenSeenCount?: number;
  evacOmenLastDay?: number;
  evacDoorKnockDone?: boolean;
  evacBriefDone?: boolean;
  /** 上次触发驻地突发卡的日期 */
  lastFootholdDeckDay?: number;
  stats: Record<string, number>;
  inventory: Record<string, number>;
  /** 当前穿戴的 7 个装备槽位（无装备时对应键缺省） */
  equipment: Partial<Record<EquipSlot, EquippedItemState>>;
  /** 当前已装备在 backpack 槽位的背包内部物品（独立子空间，最多 6 格） */
  bagContents: Record<string, number>;
  /** 主背包堆叠布局（支持同物品多格拆分；缺省由 inventory 计数表归一化生成） */
  inventoryStacks?: ItemStack[];
  /** 诺亚的包 6 格堆叠布局（支持同物品多格拆分） */
  bagStacks?: ItemStack[];
  /** 储物箱 40 格固定堆叠布局（支持同物品多格拆分与精确落位） */
  storageSlots?: Array<ItemStack | null>;
  /** 同行角色随身口袋（每名角色 2 格；npcId -> 堆叠列表，离队时隐藏并保留） */
  partyPockets?: Record<string, ItemStack[]>;
  /** 当天向诺亚送出女装礼盒的游戏日（用于隔日清晨触发） */
  noahDressGiftedDay?: number;
  /** 与诺亚入夜长谈累计次数（同时镜像至 player.flags / npc.flags） */
  noahDeepTalkCount?: number;
  /** 与诺亚共同高危探索安全撤离累计次数（预留计数钩子） */
  noahCoopSurviveCount?: number;
  tags: string[];
  flags: Record<string, FlagValue>;
  triggeredOnce: string[];
  visitedNodes: string[];
  log: LogEntry[];
  logSeq: number;
  storyReading?: StoryReadingProgress;
}

export type Command =
  | { type: 'NEW_GAME'; seed?: number }
  | { type: 'PRACTICE_INPUT'; input: string; waitForText?: boolean }
  | { type: 'ALLOCATE_POINT'; attribute: string }
  | { type: 'CHOOSE'; choiceId: string; waitForText?: boolean }
  | { type: 'FINISH_CHOICE_TEXT' }
  | { type: 'LOAD_SLOT'; slotId: string }
  | { type: 'SAVE_SLOT'; slotId: string; label?: string }
  | { type: 'DELETE_SAVE'; slotId: string }
  | { type: 'IMPORT_SAVE'; raw: string; slotId: string; format?: 'auto' | 'json' | 'base64' }
  | { type: 'CONTINUE_GAME' }
  | { type: 'TRAVEL'; nodeId: string }
  | { type: 'USE_ITEM'; itemId: string; count?: number }
  | { type: 'EQUIP_ITEM'; itemId: string }
  | { type: 'UNEQUIP_ITEM'; slot: EquipSlot }
  | { type: 'MOVE_ITEM'; itemId: string; from: ItemContainerId; to: ItemContainerId; count?: number; fromSlot?: number; toSlot?: number; targetItemId?: string; fromStack?: number; targetStack?: number; toEmptySlot?: boolean }
  | { type: 'GIVE_GIFT'; itemId: string; targetNpcId?: string }
  | { type: 'TOGGLE_PARTY_MEMBER'; npcId: string }
  | { type: 'SUBMIT_NAME'; name: string }
  | { type: 'MARK_CODEX_READ'; entryId: string }
  | { type: 'MARK_ALL_CODEX_READ' }
  | { type: 'PLACEHOLDER_EXIT'; placeholderKey: string }
  | { type: 'INSPECT_ITEM'; itemId: string }
  | { type: 'TRANSFER_ITEM'; itemId: string; toStorage: boolean; count?: number }
  | { type: 'TAKE_PENDING_LOOT'; itemId: string; to: 'inventory' | 'bag'; swapItemId?: string }
  | { type: 'DISCARD_PENDING_LOOT'; itemId?: string }
  | { type: 'STORAGE_TRANSFER_ALL'; toStorage: boolean; container?: ItemContainerId }
  | { type: 'BARTER_ITEM'; tradeId: string }
  | { type: 'COMPLETE_TIMED_OBJECTIVE'; objectiveId: string }
  | { type: 'COMBAT_ACTION'; action: 'attack' | 'spell' | 'defend' | 'item' | 'retreat'; spellId?: string; itemId?: string }
  | { type: 'COMBAT_SUPPORT'; kind: 'mana' | 'distract' }
  | { type: 'COMBAT_COVER' }
  | { type: 'TOGGLE_CARD'; cardId: string }
  | { type: 'CHOOSE_CARD'; cardId: string; choiceId: string }
  | { type: 'COLLECT_REGION' }
  | { type: 'OPEN_EXPLORE_REGION'; regionId: string }
  | { type: 'WORLD_MAP_PATH_TRAVEL'; targetNodeId: string }
  | { type: 'EXPLORE_V2_SCOUT' }
  | { type: 'EXPLORE_V2_MOVE'; cardId: string }
  | { type: 'EXPLORE_V2_INVESTIGATE' }
  | { type: 'EXPLORE_V2_REST' }
  | { type: 'EXPLORE_V2_CHOOSE'; choiceId: string }
  | { type: 'EXPLORE_V2_ADVANCE' }
  | { type: 'EXPLORE_V2_RETREAT' }
  | { type: 'FOOTHOLD_DECK' }
  | { type: 'SET_VIGIL'; mode: 'lit' | 'dim' | 'dark' }
  | { type: 'SLEEP_VIGIL'; mode: 'lit' | 'dim' | 'dark' }
  | { type: 'REFRESH_NPC_ECO' };

export interface ScavengePoolEntry {
  itemId: string;
  /** 关联 NPC：该 NPC 永久离场后本条目永久不进入搜刮池 */
  npcId?: string;
  condition?: Condition;
  weight?: number;
}

export interface ScavengePoolDef {
  id: string;
  entries: ScavengePoolEntry[];
}
