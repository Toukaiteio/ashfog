import { z } from 'zod';

export type IntelLevel = 'unknown' | 'rumored' | 'visited';

export interface RegionIntelState {
  intelLevel: IntelLevel;
  /** 探索度 0~100 */
  exploration: number;
  /** rumored 阶段展示用的传闻雾浓度等级（low/mid/high） */
  rumoredFog?: 'low' | 'mid' | 'high';
  /** rumored / visited 阶段显示的备注 i18n key */
  noteKey?: string;
}

export const RegionIntelStateSchema = z.object({
  intelLevel: z.enum(['unknown', 'rumored', 'visited']),
  exploration: z.number().min(0).max(100),
  rumoredFog: z.enum(['low', 'mid', 'high']).optional(),
  noteKey: z.string().min(1).optional(),
});

export const RegionIntelMapSchema = z.record(z.string(), RegionIntelStateSchema);

export const REGION_IDS = {
  dormHall: 'dorm_hall',
  dormOutskirts: 'dorm_outskirts',
  campusShop: 'campus_shop',
  teachingCorridor: 'teaching_corridor',
} as const;

export function createInitialRegionIntel(): Record<string, RegionIntelState> {
  return {
    [REGION_IDS.dormHall]: { intelLevel: 'visited', exploration: 0 },
    [REGION_IDS.dormOutskirts]: { intelLevel: 'unknown', exploration: 0 },
    [REGION_IDS.campusShop]: { intelLevel: 'unknown', exploration: 0 },
    [REGION_IDS.teachingCorridor]: { intelLevel: 'unknown', exploration: 0 },
  };
}
