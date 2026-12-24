import { ICON_SVGS } from './iconAssets';
import type { IconName } from './iconAssets';

export interface IconProps {
  /** 数据层字符串 icon key，例如 'flame'；未知 key 回退为中性圆环 */
  name: string;
  size?: number;
  className?: string;
}

export const ICON_NAMES = Object.keys(ICON_SVGS) as IconName[];

function resolveName(name: string): IconName {
  return (name in ICON_SVGS ? name : 'circle') as IconName;
}

function innerOf(name: string): string {
  const raw = ICON_SVGS[resolveName(name)];
  const openEnd = raw.indexOf('>');
  const closeStart = raw.lastIndexOf('</svg>');
  return openEnd >= 0 && closeStart > openEnd ? raw.slice(openEnd + 1, closeStart) : '';
}

/**
 * 统一 SVG 图标组件：<Icon name="flame" size={14} />
 * - 全站仅使用 Phosphor regular 细线字重
 * - fill=currentColor，颜色完全由外层 CSS 控制（默认次级文字色，悬停/高亮时继承反色）
 */
export function Icon({ name, size = 14, className = '' }: IconProps): SVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', ['ui-icon', className].filter(Boolean).join(' '));
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 256 256');
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.innerHTML = innerOf(name);
  return svg;
}

/** 供 innerHTML 模板复用同一套 Phosphor SVG（不引入额外图标来源） */
export function iconMarkup({ name, size = 14, className = '' }: IconProps): string {
  const cls = ['ui-icon', className].filter(Boolean).join(' ');
  return `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true" focusable="false">${innerOf(name)}</svg>`;
}
