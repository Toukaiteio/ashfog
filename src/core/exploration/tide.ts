/**
 * 昼夜时段与灰雾潮汐（基于游戏内分钟时间自动推导）：
 * - 06:00–10:00：清晨 · 雾气渐散（室外污染倍率 1.0x）
 * - 10:00–16:00：午间 · 低雾窗口（室外污染倍率 0.5x）
 * - 16:00–19:00：傍晚 · 雾气回涌（室外污染倍率 1.0x）
 * - 19:00–06:00：入夜 · 浓雾弥漫（室外污染倍率 1.2x，室外敌方攻击 +1）
 */

export type TidePhase = 'dawn' | 'noon' | 'dusk' | 'night';

export interface TideInfo {
  phase: TidePhase;
  nameKey: string;
  fogMultiplier: number;
  enemyAtkBonus: number;
}

export function getTideInfo(timeMinutes: number): TideInfo {
  const rem = ((Math.floor(timeMinutes) % 1440) + 1440) % 1440;
  const mins = Math.floor(rem / 60) * 60 + (rem % 60);
  if (mins >= 6 * 60 && mins < 10 * 60) {
    return { phase: 'dawn', nameKey: 'explore.tide.dawn', fogMultiplier: 1.0, enemyAtkBonus: 0 };
  }
  if (mins >= 10 * 60 && mins < 16 * 60) {
    return { phase: 'noon', nameKey: 'explore.tide.noon', fogMultiplier: 0.5, enemyAtkBonus: 0 };
  }
  if (mins >= 16 * 60 && mins < 19 * 60) {
    return { phase: 'dusk', nameKey: 'explore.tide.dusk', fogMultiplier: 1.0, enemyAtkBonus: 0 };
  }
  return { phase: 'night', nameKey: 'explore.tide.night', fogMultiplier: 1.2, enemyAtkBonus: 1 };
}

/** 室外区域判断：宿舍楼外围等户外地点受灰雾潮汐影响 */
export function isOutdoorNode(nodeId: string): boolean {
  return [
    'dorm_outskirts', 'campus_shop', 'teaching_corridor', 'region_shed_yard', 'region_clinic_wing', 'region_bleachers',
    'campus_boulevard', 'campus_fountain', 'oran_south_gate', 'campus_sports_field', 'central_plaza', 'region_back_lot',
  ].includes(nodeId);
}
