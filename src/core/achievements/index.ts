import { z } from 'zod';

/** 纯数据驱动的成就定义（文案走 i18n 模块化注册） */
export interface AchievementDefinition {
  id: string;
  titleKey: string;
  descriptionKey: string;
  /** 隐藏成就未解锁前不展示详情 */
  hidden?: boolean;
}

export const AchievementDefinitionSchema = z.object({
  id: z.string().min(1),
  titleKey: z.string().min(1),
  descriptionKey: z.string().min(1),
  hidden: z.boolean().optional(),
});

export const AchievementProgressSchema = z.object({
  unlockedAt: z.number(),
});

export const AchievementsStateSchema = z.record(z.string(), AchievementProgressSchema);

export function createEmptyAchievements(): Record<string, { unlockedAt: number }> {
  return {};
}
