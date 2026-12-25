/** 主角默认名字（新建游戏、行内命名兜底与旧存档迁移共用）。 */
export const DEFAULT_PLAYER_NAME = '旅人';

/** 主角名字长度上限（行内命名输入与 schema 共用，1~12 字符）。 */
export const PLAYER_NAME_MAX_LENGTH = 12;

/** 主角默认性别。 */
export const DEFAULT_PLAYER_GENDER = 'male' as const;

/** 生存指标默认值（新建游戏与旧存档迁移共用）。 */
export const DEFAULT_SURVIVAL_STATS = {
  hunger: 85,
  thirst: 85,
  nutrition: 90,
} as const;

/** 规范化主角名字：去首尾空白、空值回退默认名、超长截断到上限。 */
export function normalizePlayerName(raw: string, fallback = DEFAULT_PLAYER_NAME): string {
  const trimmed = raw.trim();
  return (trimmed.length > 0 ? trimmed : fallback).slice(0, PLAYER_NAME_MAX_LENGTH);
}

/** HUD 功能模块清单（与 HudModule 类型一一对应） */
export const HUD_MODULES = [
  'time',
  'environment',
  'objective',
  'inventory',
  'survival',
  'vitals',
  'npc',
  'map',
] as const;

export type HudModule = (typeof HUD_MODULES)[number];

/** 全部 HUD 模块未解锁（纯叙事沉浸开局） */
export function createLockedHudMap(): Record<HudModule, boolean> {
  return Object.fromEntries(HUD_MODULES.map((m) => [m, false])) as Record<HudModule, boolean>;
}

/** 全部 HUD 模块已解锁（旧存档迁移、完整沙盒开局共用） */
export function createAllUnlockedHudMap(): Record<HudModule, boolean> {
  return Object.fromEntries(HUD_MODULES.map((m) => [m, true])) as Record<HudModule, boolean>;
}

/** 序章时间设定：第 day 天 hh:mm（内部第 1 天 = 0 起始偏移） */
export function prologueTimeMinutes(day: number, hh: number, mm: number): number {
  return (day - 1) * 1440 + hh * 60 + mm;
}
