/**
 * 核心领域类型定义（纯类型 + Zod 校验 schema 在 schemas.ts）。
 * 本文件不依赖任何 UI 框架或 content 目录。
 */

import type { NpcRuntimeState, NpcStatus } from './npc/types';
import type { HudModule } from './defaults';
import type { CodexState } from './glossary';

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

export type StatOp = 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte';

export type Condition =
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition }
  | { stat: string; op: StatOp; value: number }
  | { hasTag: string }
  | { hasItem: string; count?: number }
  | { flag: string; equals: boolean | number | string }
  | { npcAffection: string; op: StatOp; value: number }
  | { npcRomanceable: string; equals?: boolean }
  | { npcStatus: string; equals: NpcStatus }
  | { npcRemoved: string; equals?: boolean }
  | { isCompanion: string; equals?: boolean }
  | { hasFlag: string; equals?: FlagValue }
  | { phase: 'prologue' | 'world' }
  | { event: { path: string; op: StatOp; value: number | string | boolean } };

export type Effect =
  | { type: 'modifyStat'; target: string; delta?: number; set?: number; variance?: number; reasonKey?: string }
  | { type: 'addItem'; itemId: string; count?: number }
  | { type: 'removeItem'; itemId: string; count?: number }
  | { type: 'addTag'; tagId: string }
  | { type: 'removeTag'; tagId: string }
  | { type: 'advanceTime'; minutes: number }
  | { type: 'setFlag'; key: string; value: boolean | number | string; scope?: 'player' | 'world' }
  | { type: 'gotoNode'; nodeId: string }
  | { type: 'emitLog'; key?: string; keys?: string[]; style?: LogStyle; params?: Record<string, string | number> }
  | { type: 'feedback'; kind: 'shake' | 'flash' | 'pop'; tone?: ToneColor }
  | { type: 'modifyNpcAffection'; npcId: string; delta?: number; set?: number }
  | { type: 'setNpcMet'; npcId: string; met?: boolean }
  | { type: 'setNpcStatus'; npcId: string; status: NpcStatus }
  | { type: 'setNpcCompanion'; npcId: string; isCompanion: boolean }
  | { type: 'removeNpcPermanently'; npcId: string }
  | { type: 'unlockAchievement'; id: string }
  | { type: 'setPlayerName'; name: string }
  | { type: 'unlockHudModules'; modules: HudModule[] }
  | { type: 'setObjective'; textKey: string }
  | { type: 'setTime'; minutes: number }
  | { type: 'useItem'; itemId: string; count?: number }
  | { type: 'unlockGlossary'; entryId: string }
  | { type: 'unlockGlossaryStage'; entryId: string; stageId: string }
  | { type: 'blackout'; duration?: number };

export interface BadgeView {
  text: string;
  tone: ToneColor;
}

export interface EventChoice {
  id: string;
  labelKey: string;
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
  /** 是否为框架最小沙盒节点（可选标记，供内容工具识别） */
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
  order: number;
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
  /** 声明式使用效果：在背包点击即可触发（纯数据驱动） */
  useEffects?: Effect[];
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
  ITEM_REMOVED: { itemId: string; count: number };
  TAG_ADDED: { tagId: string };
  TAG_REMOVED: { tagId: string };
  NODE_ENTERED: { nodeId: string; previousId?: string };
  CHOICE_SELECTED: { nodeId: string; choiceId: string; risk?: ToneColor };
  TEXT_RENDER_REQUEST: { entry: LogEntry };
  TRIGGER_FIRED: { triggerId: string; event: string };
  LOG_APPENDED: { entry: LogEntry };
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
  CINEMATIC_BLACKOUT: { duration: number };
};

export type EventType = keyof EventPayloadMap;

export const EVENT_TYPES: EventType[] = [
  'GAME_STARTED',
  'TIME_ADVANCED',
  'STAT_CHANGED',
  'CORRUPTION_CHANGED',
  'ITEM_ADDED',
  'ITEM_REMOVED',
  'TAG_ADDED',
  'TAG_REMOVED',
  'NODE_ENTERED',
  'CHOICE_SELECTED',
  'TEXT_RENDER_REQUEST',
  'TRIGGER_FIRED',
  'LOG_APPENDED',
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
  'CINEMATIC_BLACKOUT',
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

export interface PlayerState {
  /** 主角名字；支持 i18n 的 {playerName} 占位符自动注入 */
  name: string;
  gender: Gender;
  /** 预留剧情事件与特殊互动标记位 */
  flags: Record<string, FlagValue>;
}

export interface GameState {
  schemaVersion: number;
  runId: string;
  rngState: number;
  phase: 'prologue' | 'world';
  locationId: string;
  time: number;
  player: PlayerState;
  /** 模块级 HUD 解锁状态：某模块为 true 时对应 HUD 模块平滑滑入 */
  unlockedHud: Record<HudModule, boolean>;
  /** 当前目标文案 key（支持运行期 setObjective 动态更新） */
  objectiveKey: string | null;
  /** NPC 运行时状态，按 NPC id 索引 */
  npcs: Record<string, NpcRuntimeState>;
  /** JRPG 分阶段图鉴解锁进度（跨存档持久化） */
  codex: CodexState;
  /** 已解锁成就：achievementId -> 解锁时间（游戏内分钟数） */
  achievements: Record<string, { unlockedAt: number }>;
  stats: Record<string, number>;
  inventory: Record<string, number>;
  tags: string[];
  flags: Record<string, FlagValue>;
  triggeredOnce: string[];
  visitedNodes: string[];
  log: LogEntry[];
  logSeq: number;
}

export type Command =
  | { type: 'NEW_GAME'; seed?: number }
  | { type: 'CHOOSE'; choiceId: string }
  | { type: 'LOAD_SLOT'; slotId: string }
  | { type: 'SAVE_SLOT'; slotId: string; label?: string }
  | { type: 'DELETE_SAVE'; slotId: string }
  | { type: 'IMPORT_SAVE'; raw: string; slotId: string; format?: 'auto' | 'json' | 'base64' }
  | { type: 'CONTINUE_GAME' }
  | { type: 'TRAVEL'; nodeId: string }
  | { type: 'USE_ITEM'; itemId: string; count?: number }
  | { type: 'SUBMIT_NAME'; name: string }
  | { type: 'MARK_CODEX_READ'; entryId: string }
  | { type: 'MARK_ALL_CODEX_READ' };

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
