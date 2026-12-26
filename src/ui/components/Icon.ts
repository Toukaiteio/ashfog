import { ICONS, iconHtml, type IconName as RegistryIconName } from '../icons';
export type { IconName } from './iconAssets';

export interface IconProps {
  name: string;
  size?: number;
  className?: string;
}

export const ICON_NAMES = Object.keys(ICONS) as RegistryIconName[];

function rawSvg(name: string): string {
  return iconHtml(name);
}

function innerOf(name: string): string {
  const raw = rawSvg(name);
  const openEnd = raw.indexOf('>');
  const closeStart = raw.lastIndexOf('</svg>');
  return openEnd >= 0 && closeStart > openEnd ? raw.slice(openEnd + 1, closeStart) : '';
}

/** 统一 SVG 图标组件：所有路径均来自 src/ui/icons.ts 的定稿几何线稿 */
export function Icon({ name, size = 16, className = '' }: IconProps): SVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', ['ui-icon', className].filter(Boolean).join(' '));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.5');
  svg.setAttribute('stroke-linecap', 'square');
  svg.setAttribute('stroke-linejoin', 'miter');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.innerHTML = innerOf(name);
  return svg;
}

export function iconMarkup({ name, size = 16, className = '' }: IconProps): string {
  const raw = rawSvg(name);
  const cls = ['ui-icon', className].filter(Boolean).join(' ');
  return raw.replace('<svg ', `<svg class="${cls}" width="${size}" height="${size}" `);
}
