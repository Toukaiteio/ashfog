import { ICON_ALIASES, ICONS, iconHtml } from '../icons';

/** 统一从 src/ui/icons.ts 导出所有 SVG（含旧数据 key 别名映射） */
export const ICON_SVGS: Record<string, string> = Object.fromEntries(
  [...new Set([...Object.keys(ICONS), ...Object.keys(ICON_ALIASES)])].map((k) => [k, iconHtml(k)]),
);

export type IconName = string;
