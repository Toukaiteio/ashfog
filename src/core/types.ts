/**
 * 核心领域类型定义（纯类型 + Zod 校验 schema 在 schemas.ts）。
 * 本文件不依赖任何 UI 框架或 content 目录。
 */

export type ToneColor = 'neutral' | 'safe' | 'warn' | 'danger' | 'arcane';

export type LogStyle = 'narrative' | 'system' | 'safe' | 'warn' | 'danger' | 'critical' | 'relic';

export interface LogEntry {
  id: string;
  seq: number;
  style: LogStyle;
  key: string;
  params?: Record<string, string | number>;
  text: string;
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
  | { phase: 'prologue' | 'world' }
  | { event: { path: string; op: StatOp; value: number | string | boolean } };

export type Effect =
  | { type: 'modifyStat'; target: string; delta?: number; set?: number; variance?: number; reasonKey?: string }
  | { type: 'addItem'; itemId: string; count?: number }
  | { type: 'removeItem'; itemId: string; count?: number }
  | { type: 'addTag'; tagId: string }
  | { type: 'removeTag'; tagId: string }
  | { type: 'advanceTime'; minutes: number }
  | { type: 'setFlag'; key: string; value: boolean | number | string }
  | { type: 'gotoNode'; nodeId: string }
  | { type: 'emitLog'; key: string; style?: LogStyle; params?: Record<string, string | number> }
  | { type: 'feedback'; kind: 'shake' | 'flash' | 'pop'; tone?: ToneColor };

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
  effects: Effect[];
}

export interface NodeConditionalText {
  condition: Condition;
  key: string;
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

export interface EventNode {
  id: string;
  titleKey: string;
  phase: 'prologue' | 'world';
  world?: NodeWorldInfo;
  textKeys: string[];
  conditionalText?: NodeConditionalText[];
  choices: EventChoice[];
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
];

export interface TriggerDef {
  id: string;
  on: EventType;
  condition?: Condition;
  effects: Effect[];
  once?: boolean;
  priority?: number;
}

export type FlagValue = boolean | number | string;

export interface GameState {
  schemaVersion: number;
  runId: string;
  rngState: number;
  phase: 'prologue' | 'world';
  locationId: string;
  time: number;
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
  | { type: 'USE_ITEM'; itemId: string };
