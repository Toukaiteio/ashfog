import { z } from 'zod';

export type QuestType = 'main' | 'side' | 'npc';
export type QuestStatus = 'active' | 'completed' | 'failed';
export type QuestUpdateAction = 'accepted' | 'completed' | 'failed';

/** 纯数据驱动的任务定义 */
export interface QuestDefinition {
  id: string;
  type: QuestType;
  titleKey: string;
  descriptionKey: string;
  /** 仅 type === 'npc' 时填写 */
  giverNpcId?: string;
  /** 后续玩法预留的结构化标记（非玩家可见文案），例如未来救回时的少量好感收益 */
  reserve?: Record<string, boolean | number | string>;
  /** 阶段由已有剧情标记推导，旧存档不需要另存一份进度。 */
  stages?: Array<{ id: string; titleKey: string; flags: string[] }>;
}

export interface QuestProgress {
  status: QuestStatus;
  acceptedAt: number;
  completedAt?: number;
}

export const QuestDefinitionSchema = z
  .object({
    id: z.string().min(1),
    type: z.enum(['main', 'side', 'npc']),
    titleKey: z.string().min(1),
    descriptionKey: z.string().min(1),
    giverNpcId: z.string().min(1).optional(),
    reserve: z.record(z.union([z.boolean(), z.number(), z.string()])).optional(),
    stages: z.array(z.object({
      id: z.string().min(1), titleKey: z.string().min(1), flags: z.array(z.string().min(1)).min(1),
    })).min(1).optional(),
  })
  .superRefine((q, ctx) => {
    if (q.type === 'npc' && !q.giverNpcId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `NPC 委托任务 ${q.id} 必须填写 giverNpcId` });
    }
    if (q.type !== 'npc' && q.giverNpcId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `仅 NPC 委托任务可填写 giverNpcId：${q.id}` });
    }
  });

export const QuestProgressSchema = z.object({
  status: z.enum(['active', 'completed', 'failed']),
  acceptedAt: z.number(),
  completedAt: z.number().optional(),
});

export const QuestsStateSchema = z.record(z.string(), QuestProgressSchema);
