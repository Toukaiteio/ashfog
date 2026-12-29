import type { GameEngine } from '../GameEngine';
import type { GameState } from '../types';
import { isNpcPermanentlyRemoved } from '../npc/state';
import { ownsItemAnywhere } from '../equipment';

/** 艾琳从昏迷到可触发苏醒所需的照看进度 */
export const AILIN_CARE_TARGET = 3;

export const AILIN_CARE_PROGRESS_FLAG = 'ailin_care_progress';
export const AILIN_READY_TO_WAKE_FLAG = 'ailin_ready_to_wake';
export const NOAH_HELPING_AILIN_FLAG = 'noah_helping_ailin';
export const NOAH_AILIN_REPORTS_SEEN_FLAG = 'noah_ailin_reports_seen';
export const SELF_AILIN_VISITS_SEEN_FLAG = 'self_ailin_visits_seen';

export interface SelfCareVisitDef {
  id: string;
  keys: readonly string[];
  /** 为 true 时仅在本次照应即将/已经达到可苏醒阈值时触发 */
  wakeHintOnly?: boolean;
}

/**
 * 玩家亲自去 304 照应艾琳的剧情池（6 条日常不重复随机 + 1 条临近苏醒演出 = 7 条）。
 * 保持克制、男女有别、不越界，重心放在替熬夜的莉娜搭把手。
 */
export const SELF_AILIN_VISIT_POOL: readonly SelfCareVisitDef[] = [
  { id: 's1', keys: ['npc.ailin_care.self_s1_1', 'npc.ailin_care.self_s1_2'] },
  { id: 's2', keys: ['npc.ailin_care.self_s2_1', 'npc.ailin_care.self_s2_2'] },
  { id: 's3', keys: ['npc.ailin_care.self_s3_1', 'npc.ailin_care.self_s3_2'] },
  { id: 's4', keys: ['npc.ailin_care.self_s4_1', 'npc.ailin_care.self_s4_2'] },
  { id: 's5', keys: ['npc.ailin_care.self_s5_1', 'npc.ailin_care.self_s5_2'] },
  { id: 's6', keys: ['npc.ailin_care.self_s6_1', 'npc.ailin_care.self_s6_2'] },
  { id: 's7', keys: ['npc.ailin_care.self_s7_1', 'npc.ailin_care.self_s7_2'], wakeHintOnly: true },
];

export interface NoahAilinReportDef {
  id: string;
  key: string;
  minNoahAttitude?: number;
  requiresBracelet?: boolean;
  onEmitFlag?: string;
}

/**
 * 诺亚帮忙照看艾琳后的小汇报池（8 条，远大于 3 点苏醒进度所需天数）。
 * 随机抽取且不重复；其中 r6 / r8 仅在诺亚态度 >= 60 时加入候选，r6 还会挂出回复选项。
 */
export const NOAH_AILIN_REPORT_POOL: readonly NoahAilinReportDef[] = [
  { id: 'r1', key: 'npc.ailin_care.report_r1' },
  { id: 'r2', key: 'npc.ailin_care.report_r2' },
  { id: 'r3', key: 'npc.ailin_care.report_r3' },
  { id: 'r4', key: 'npc.ailin_care.report_r4' },
  { id: 'r5', key: 'npc.ailin_care.report_r5' },
  {
    id: 'r6',
    key: 'npc.ailin_care.report_r6',
    minNoahAttitude: 60,
    requiresBracelet: true,
    onEmitFlag: 'noah_asked_bracelet_pending',
  },
  { id: 'r7', key: 'npc.ailin_care.report_r7' },
  { id: 'r8', key: 'npc.ailin_care.report_r8', minNoahAttitude: 60 },
];

export function parseSeenReportIds(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

/** 按当前诺亚态度与已读列表随机挑选一条未重复的汇报；池子耗尽时返回 null */
export function pickNextNoahAilinReport(
  state: GameState,
  rand: () => number,
): NoahAilinReportDef | null {
  const seen = new Set(parseSeenReportIds(state.player.flags[NOAH_AILIN_REPORTS_SEEN_FLAG]));
  const attitude = state.npcs.noah?.attitude ?? state.npcs.noah?.affection ?? 0;
  const candidates = NOAH_AILIN_REPORT_POOL.filter((entry) => {
    if (seen.has(entry.id)) return false;
    if (entry.minNoahAttitude !== undefined && attitude < entry.minNoahAttitude) return false;
    if (
      entry.requiresBracelet &&
      !ownsItemAnywhere(state, 'lina_braided_bracelet') &&
      !ownsItemAnywhere(state, 'lina_bracelet')
    ) {
      return false;
    }
    return true;
  });
  if (candidates.length === 0) return null;
  const idx = Math.min(candidates.length - 1, Math.floor(rand() * candidates.length));
  return candidates[idx];
}

/** 随机抽取一条未重复的「亲自去 304 照应」演出；达到可苏醒阈值时优先触发未看过的 s7 */
export function pickNextSelfCareVisit(
  state: GameState,
  rand: () => number,
): SelfCareVisitDef | null {
  const seen = new Set(parseSeenReportIds(state.player.flags[SELF_AILIN_VISITS_SEEN_FLAG]));
  const progress = Number(state.player.flags[AILIN_CARE_PROGRESS_FLAG] ?? 0);
  if (progress >= AILIN_CARE_TARGET) {
    const wakeHint = SELF_AILIN_VISIT_POOL.find((entry) => entry.wakeHintOnly && !seen.has(entry.id));
    if (wakeHint) return wakeHint;
  }
  const candidates = SELF_AILIN_VISIT_POOL.filter((entry) => !entry.wakeHintOnly && !seen.has(entry.id));
  if (candidates.length === 0) return null;
  const idx = Math.min(candidates.length - 1, Math.floor(rand() * candidates.length));
  return candidates[idx];
}

/** 玩家完成一次亲自去 304 照应后，记录已看并输出对应多段日志 */
export function emitNextSelfCareAilinLog(engine: GameEngine): SelfCareVisitDef | null {
  const picked = pickNextSelfCareVisit(engine.store.getState(), () => engine.rng.next());
  if (!picked) return null;
  engine.store.mutate((st) => {
    const seen = parseSeenReportIds(st.player.flags[SELF_AILIN_VISITS_SEEN_FLAG]);
    seen.push(picked.id);
    st.player.flags[SELF_AILIN_VISITS_SEEN_FLAG] = seen.join(',');
  });
  picked.keys.forEach((key, idx) => engine.appendLog(key, 'narrative', undefined, idx === 0));
  return picked;
}

/** 睡醒后自动推进委托诺亚照看艾琳的进度并输出一条不重复的小汇报 */
export function runPostSleepAilinCare(engine: GameEngine): void {
  const s = engine.store.getState();

  // 艾琳已不在昏迷态时，自动清理委托标记，避免时刻表残留
  if (s.npcs.ailin?.status !== 'coma') {
    if (s.player.flags[NOAH_HELPING_AILIN_FLAG] === true) {
      engine.store.mutate((st) => {
        st.player.flags[NOAH_HELPING_AILIN_FLAG] = false;
      });
    }
    return;
  }

  if (s.player.flags.lina_ailin_stage !== 'completed') return;
  if (s.player.flags[NOAH_HELPING_AILIN_FLAG] !== true) return;
  if (s.player.flags.noah_awake !== true) return;
  if (s.npcs.noah?.status !== 'normal' || isNpcPermanentlyRemoved(s, 'noah')) return;

  const picked = pickNextNoahAilinReport(s, () => engine.rng.next());
  engine.store.mutate((st) => {
    const nextProgress = Number(st.player.flags[AILIN_CARE_PROGRESS_FLAG] ?? 0) + 1;
    st.player.flags[AILIN_CARE_PROGRESS_FLAG] = nextProgress;
    if (picked) {
      const seen = parseSeenReportIds(st.player.flags[NOAH_AILIN_REPORTS_SEEN_FLAG]);
      seen.push(picked.id);
      st.player.flags[NOAH_AILIN_REPORTS_SEEN_FLAG] = seen.join(',');
      if (picked.onEmitFlag) {
        st.player.flags[picked.onEmitFlag] = true;
      }
    }
    if (nextProgress >= AILIN_CARE_TARGET) {
      st.player.flags[AILIN_READY_TO_WAKE_FLAG] = true;
    }
  });

  if (picked) {
    engine.appendLog(picked.key, 'narrative');
  }
}
