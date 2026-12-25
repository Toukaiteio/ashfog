import { z } from 'zod';
import type { GameState } from './types';
import type { NpcRelationship, NpcStatus } from './npc/types';
import { isNpcPermanentlyRemoved, relationshipForAffection } from './npc/state';

export type GlossaryType = 'loc' | 'npc' | 'term' | 'item';

export interface GlossaryStage {
  id: string; // 如 'after_disaster'、'found_bag'
  textKey: string; // 对应 i18n 键
  /** 可选：当关联 NPC（linkedNpcId）关系达到该阶段或更高时自动解锁（也可由效果手动触发） */
  unlockWhenRelationship?: NpcRelationship;
}

export interface GlossaryEntry {
  id: string; // 如 'loc:oran_city'、'term:magic_tower'
  type: GlossaryType;
  titleKey: string;
  baseDescriptionKey: string;
  stages?: GlossaryStage[]; // 按剧情/交互逐步解锁的追加信息
  linkedNpcId?: string;
  linkedItemId?: string;
}

export interface CodexEntryProgress {
  unlockedAt: number;
  unlockedStages: string[];
  unread: boolean;
}

export interface CodexState {
  entries: Record<string, CodexEntryProgress>;
}

export const GlossaryEntrySchema = z
  .object({
    id: z
      .string()
      .min(3)
      .refine((v) => {
        const [prefix, rest] = v.split(':');
        return (['loc', 'npc', 'term', 'item'] as string[]).includes(prefix) && !!rest && !rest.includes(':');
      }, { message: '词条 id 必须形如 type:slug（loc/npc/term/item）' }),
    type: z.enum(['loc', 'npc', 'term', 'item']),
    titleKey: z.string().min(1),
    baseDescriptionKey: z.string().min(1),
    stages: z.array(z.object({ id: z.string().min(1), textKey: z.string().min(1), unlockWhenRelationship: z.enum(['stranger', 'acquaintance', 'friend', 'close', 'partner', 'disliked']).optional() })).optional(),
    linkedNpcId: z.string().min(1).optional(),
    linkedItemId: z.string().min(1).optional(),
  })
  .superRefine((entry, ctx) => {
    const prefix = entry.id.split(':')[0];
    if (prefix !== entry.type) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `词条 id 前缀 (${prefix}) 与 type (${entry.type}) 不一致` });
    }
    if (entry.linkedNpcId && entry.type !== 'npc') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `仅 npc 类型词条可关联 linkedNpcId：${entry.id}` });
    }
    if (entry.linkedItemId && entry.type !== 'item') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `仅 item 类型词条可关联 linkedItemId：${entry.id}` });
    }
    if (entry.stages) {
      const seen = new Set<string>();
      for (const st of entry.stages) {
        if (seen.has(st.id)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `词条 ${entry.id} 重复 stage id：${st.id}` });
        seen.add(st.id);
      }
    }
  });

export const CodexStateSchema = z.object({
  entries: z.record(
    z.object({
      unlockedAt: z.number(),
      unlockedStages: z.array(z.string()),
      unread: z.boolean(),
    }),
  ),
});

export function createEmptyCodex(): CodexState {
  return { entries: {} };
}

/** 计算图鉴未读词条数量（入口纯数字提示） */
export function getCodexUnreadCount(codex: CodexState | undefined): number {
  if (!codex) return 0;
  return Object.values(codex.entries).filter((e) => e.unread).length;
}

/** 按已解锁顺序返回该词条的已解锁阶段定义（自动过滤定义中不存在的 stage） */
export function getUnlockedStages(entry: GlossaryEntry, progress: CodexEntryProgress | undefined): GlossaryStage[] {
  if (!progress || !entry.stages) return [];
  const byId = new Map(entry.stages.map((s) => [s.id, s]));
  const out: GlossaryStage[] = [];
  for (const id of progress.unlockedStages) {
    const st = byId.get(id);
    if (st && !out.some((o) => o.id === id)) out.push(st);
  }
  return out;
}

export interface GlossaryNpcRuntimeInfo {
  status: NpcStatus;
  isCompanion: boolean;
  relationship: NpcRelationship;
  /** 与 npcView 一致的展示状态 key（如 npc.status.missing / npc.status.companion） */
  statusKey: string;
  relationshipKey: string;
}

/**
 * 实时读取词条关联 NPC 的当前状态与关系阶段（只读 StateStore，数据单一来源）。
 * 若 NPC 尚未写入 state.npcs，但有 NPC 定义（传入 initialAffection/romanceable），按初始值推导。
 */
export function resolveGlossaryNpcRuntime(
  entry: GlossaryEntry,
  state: GameState,
  npcMeta?: { initialAffection: number; romanceable: boolean },
): GlossaryNpcRuntimeInfo | null {
  if (!entry.linkedNpcId) return null;
  const runtime = state.npcs[entry.linkedNpcId];
  const affection = runtime?.affection ?? npcMeta?.initialAffection ?? 0;
  const romanceable = npcMeta?.romanceable ?? false;
  const met = runtime?.met ?? false;
  const status: NpcStatus = runtime?.status ?? 'normal';
  const isCompanion = runtime?.isCompanion ?? false;
  const relationship: NpcRelationship =
    runtime?.relationship ?? (met ? relationshipForAffection(affection, romanceable) : 'stranger');

  let statusKey = 'npc.status.normal';
  if (isNpcPermanentlyRemoved(state, entry.linkedNpcId) || status === 'estranged') statusKey = 'npc.status.estranged';
  else if (status === 'missing') statusKey = 'npc.status.missing';
  else if (status === 'injured') statusKey = 'npc.status.injured';
  else if (status === 'dead') statusKey = 'npc.status.dead';
  else if (isCompanion) statusKey = 'npc.status.companion';

  return {
    status,
    isCompanion,
    relationship,
    statusKey,
    relationshipKey: `npc.relationship.${relationship}`,
  };
}
