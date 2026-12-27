/**
 * 数值规范化：重量/负重统一在这里收敛二进制浮点尾数。
 * 例如减重率 0.8 会得到 1 - 0.8 = 0.19999999999999996，
 * 不能让这种中间值直接进入状态、差值或界面文案。
 */
export function roundTo(value: number, digits = 0): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** digits;
  const sign = value < 0 ? -1 : 1;
  const rounded = Math.round((Math.abs(value) + Number.EPSILON) * factor) / factor;
  return sign * rounded;
}

/** 物品重量显示：最多两位小数，去掉无意义尾数。 */
export function formatWeight(value: number): string {
  return String(roundTo(value, 2));
}

/** 负重显示：固定一位小数。 */
export function formatLoad(value: number): string {
  return String(roundTo(value, 1));
}
