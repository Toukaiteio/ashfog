import type { GameState } from '../types';
import type { ContentRegistry } from '../Registry';
import { getNpcLocation, getTimeOfDayMinutes } from '../npc/schedule';
import { awardExperience } from './progression';
import { knowsSpell } from './config';
import { spellMastery } from './spellMastery';

export const COURSE_IDS = ['circuits', 'control', 'fieldcare'] as const;
export type CourseId = typeof COURSE_IDS[number];
export type AcademicMode = 'lesson' | 'study' | 'exam';
export const COURSES = [
  { id: 'circuits', title: '魔力回路基础', nodeId: 'campus_lecture_hall', teacher: 'horl',
    start: 13 * 60, end: 14 * 60 + 30, timetable: '13:00–14:30', spellId: 'channel' },
  { id: 'control', title: '施法控制', nodeId: 'campus_lecture_hall', teacher: 'horl',
    start: 13 * 60, end: 14 * 60 + 30, timetable: '13:00–14:30', spellId: 'micro_bolt' },
  { id: 'fieldcare', title: '野外急救', nodeId: 'region_clinic_wing', teacher: 'vera',
    start: 9 * 60, end: 10 * 60 + 30, timetable: '09:00–10:30', spellId: null },
] as const;

export function courseProgress(s: GameState, id: CourseId) {
  const f = s.player.flags;
  return { knowledge: Math.max(0, Math.min(100, Number(f[`course_${id}_knowledge`]) || 0)),
    passed: f[`course_${id}_passed`] === true };
}

/** 查看与执行复用门槛；课程不成为任何主线的前置条件。 */
export function academicSessionReason(s: GameState, reg: ContentRegistry | undefined, id: CourseId, mode: AcademicMode): string | null {
  const c = COURSES.find(c => c.id === id)!;
  const p = courseProgress(s, id);
  if (!s.player.flags.academy_enrolled) return '先到阶梯教室登记临时课程';
  if (!s.player.flags.campus_restored) return '等待校园恢复供魔后复课';
  if (mode === 'exam' && p.passed) return '这门课已经通过考核';
  if (mode !== 'exam' && p.knowledge >= 100) return '这门课的知识进度已经达到 100';
  if (mode === 'study') {
    if (s.locationId !== 'region_study_room') return '需要前往自习室';
  } else {
    if (s.locationId !== c.nodeId) return '需要到对应课堂进行实作';
    const tod = getTimeOfDayMinutes(s.time);
    if (tod < c.start || tod > c.end) return `教师接待时间：${c.timetable}`;
    if (!reg || getNpcLocation(s, reg, c.teacher) !== s.locationId || s.npcs[c.teacher]?.status !== 'normal') return '授课老师目前不在场';
    if (mode === 'exam' && p.knowledge < 60) return `知识进度 ${p.knowledge} / 60，可先听课或自习`;
  }
  const day = Math.floor(s.time / 1440) + 1;
  if (mode !== 'exam' && s.player.flags[`course_${id}_${mode}_day`] === day) return '今天已经完成这门课的这项学习';
  if (mode !== 'exam' && s.player.flags.academy_session_day === day && Number(s.player.flags.academy_session_count) >= 3) return '今天已经学习三次，先休息一下';
  return null;
}

/** 在扣时间之前记当天进度，跨午夜的自习不会占用第二天的次数。 */
export function completeAcademicSession(s: GameState, id: CourseId, mode: AcademicMode): void {
  const day = Math.floor(s.time / 1440) + 1;
  const f = s.player.flags;
  if (mode === 'exam') {
    f[`course_${id}_passed`] = true;
    awardExperience(s, 40);
    const spellId = COURSES.find(c => c.id === id)!.spellId;
    if (spellId && knowsSpell(s, spellId)) (s.spellMastery ??= {})[spellId] = Math.min(100, spellMastery(s, spellId) + 10);
    return;
  }
  const p = courseProgress(s, id);
  f[`course_${id}_knowledge`] = Math.min(100, p.knowledge + (mode === 'lesson' ? 20 : 10));
  f[`course_${id}_${mode}_day`] = day;
  f.academy_session_count = (f.academy_session_day === day ? Number(f.academy_session_count) || 0 : 0) + 1;
  f.academy_session_day = day;
  awardExperience(s, mode === 'lesson' ? 8 : 4);
}
