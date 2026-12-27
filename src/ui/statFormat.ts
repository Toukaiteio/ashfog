import type { StatDef } from '../core/types';
import { formatLoad, roundTo } from '../core/numeric';

type StatLike = Pick<StatDef, 'id' | 'min' | 'max'>;

/** 属性显示值：负重保留一位小数，其余属性保持整数。 */
export function formatStatValue(def: StatLike, value: number): string {
  return def.id === 'load' ? formatLoad(value) : String(roundTo(value, 0));
}

/** 属性变化浮字：先按显示精度收敛，避免 0.3000000000000007 这类尾数。 */
export function formatStatDelta(def: StatLike, delta: number): string {
  const rounded = roundTo(delta, def.id === 'load' ? 1 : 0);
  if (rounded === 0) return '0';
  return rounded > 0 ? `+${rounded}` : String(rounded);
}

/** 属性条百分比：固定两位小数，避免 style.width 出现长浮点尾数。 */
export function statPercent(def: StatLike, value: number): number {
  const pct = ((value - def.min) / (def.max - def.min || 1)) * 100;
  return roundTo(Math.max(0, Math.min(100, pct)), 2);
}
