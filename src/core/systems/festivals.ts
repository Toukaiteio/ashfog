import type { ContentRegistry } from '../Registry';
import type { GameState } from '../types';
import { calendarDate, calendarTime, MINUTES_PER_DAY } from '../calendar';
import { getNpcLocation, getTimeOfDayMinutes, isNpcSleeping } from '../npc/schedule';
import { isNpcPermanentlyRemoved } from '../npc/state';

export const FESTIVAL_IDS = [
  'new_dawn', 'thaw', 'spring', 'blossom', 'craft', 'midsummer', 'river', 'letters',
  'welcome', 'starlight', 'harvest', 'home_lights', 'remembrance', 'bookfair', 'winter', 'year_end',
] as const;
export type FestivalId = typeof FESTIVAL_IDS[number];
export type FestivalActivityKind = 'celebrate' | 'date';
export const FESTIVAL_DATE_NPCS = ['noah', 'lina'] as const;
export const FESTIVALS = [
  { id: 'new_dawn', month: 1, day: 1, start: 8 * 60, end: 20 * 60, dateMinutes: 0 },
  { id: 'thaw', month: 2, day: 4, start: 10 * 60, end: 18 * 60, dateMinutes: 0 },
  { id: 'spring', month: 3, day: 12, start: 9 * 60, end: 18 * 60, dateMinutes: 60 },
  { id: 'blossom', month: 4, day: 20, start: 10 * 60, end: 20 * 60, dateMinutes: 60 },
  { id: 'craft', month: 5, day: 16, start: 9 * 60, end: 18 * 60, dateMinutes: 0 },
  { id: 'midsummer', month: 6, day: 21, start: 16 * 60, end: 23 * 60, dateMinutes: 90 },
  { id: 'river', month: 7, day: 7, start: 10 * 60, end: 21 * 60, dateMinutes: 60 },
  { id: 'letters', month: 8, day: 12, start: 9 * 60, end: 21 * 60, dateMinutes: 60 },
  { id: 'welcome', month: 9, day: 7, start: 10 * 60, end: 20 * 60, dateMinutes: 60 },
  { id: 'starlight', month: 9, day: 15, start: 18 * 60, end: 24 * 60, dateMinutes: 90 },
  { id: 'harvest', month: 10, day: 1, start: 9 * 60, end: 20 * 60, dateMinutes: 0 },
  { id: 'home_lights', month: 10, day: 16, start: 17 * 60, end: 23 * 60, dateMinutes: 60 },
  { id: 'remembrance', month: 11, day: 2, start: 9 * 60, end: 20 * 60, dateMinutes: 0 },
  { id: 'bookfair', month: 11, day: 16, start: 10 * 60, end: 21 * 60, dateMinutes: 60 },
  { id: 'winter', month: 12, day: 21, start: 16 * 60, end: 23 * 60, dateMinutes: 60 },
  { id: 'year_end', month: 12, day: 31, start: 20 * 60, end: 24 * 60, dateMinutes: 90 },
] as const;

/** 地点装饰以整个区域恢复为准，不把临时灯光庇护写成黑雾已经退去。 */
export const FESTIVAL_LOCATION_GATES = {
  central_plaza: 'campus_restored', campus_fountain: 'campus_restored', campus_canteen: 'campus_restored',
  campus_lecture_hall: 'campus_restored', dorm_hall: 'campus_restored',
  poplar_market: 'poplar_restored', poplar_library: 'poplar_restored', poplar_home: 'poplar_restored',
} as const;
export type FestivalLocationId = keyof typeof FESTIVAL_LOCATION_GATES;

export function festivalLocationScene(s: GameState, reg?: ContentRegistry) {
  const f = currentFestival(s.time);
  if (!f || !festivalFreeTime(s, reg)) return null;
  const gate = FESTIVAL_LOCATION_GATES[s.locationId as FestivalLocationId];
  if (!gate || s.player.flags[gate] !== true) return null;
  return { festivalId: f.id, key: `festival_places.${f.id}.${s.locationId}` };
}

export interface FestivalActivityRequest {
  festivalId: FestivalId;
  kind: FestivalActivityKind;
  npcId?: string;
}
export interface FestivalRecord {
  celebratedAt?: number;
  date?: { npcId: string; startedAt: number };
}
export interface PendingFestivalActivity extends FestivalActivityRequest {
  key: string;
  startedAt: number;
  wasPartner: boolean;
}
export interface FestivalState {
  noticed: string[];
  events: Record<string, FestivalRecord>;
  pending?: PendingFestivalActivity;
}

export const FESTIVAL_PUBLIC_NODES = ['dorm_hall', 'campus_canteen', 'central_plaza', 'poplar_market', 'qinghe_town'] as const;
export const FESTIVAL_INVITE_NODES = [...FESTIVAL_PUBLIC_NODES, 'dorm_hub', 'region_study_room'] as const;
const publicNodes = new Set<string>(FESTIVAL_PUBLIC_NODES);
const inviteNodes = new Set<string>(FESTIVAL_INVITE_NODES);
const dialogueFlags = ['horl_intro_open', 'vera_intro_open', 'lina_intro_open', 'lina_goods_open', 'lina_ailin_flow'];

export function currentFestival(time: number) {
  const date = calendarDate(time);
  return FESTIVALS.find(f => f.month === date.month && f.day === date.day);
}

export function festivalKey(time: number, id: FestivalId): string {
  return `${calendarDate(time).year}:${id}`;
}

export function upcomingFestivals(time: number) {
  const date = calendarDate(time);
  const today = Math.floor(Math.max(0, time) / MINUTES_PER_DAY);
  return FESTIVALS.map(f => {
    let year = date.year;
    let day = calendarTime(year, f.month, f.day) / MINUTES_PER_DAY;
    if (day < today) day = calendarTime(++year, f.month, f.day) / MINUTES_PER_DAY;
    return { ...f, year, daysAway: day - today };
  }).sort((a, b) => a.daysAway - b.daysAway);
}

export function festivalHours(f: { start: number; end: number }): string {
  const clock = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
  return `${clock(f.start)}–${clock(f.end)}`;
}

/** 主线对白和实作期间不插播节日通知，也不能从节日绕开当前剧情。 */
export function festivalFreeTime(s: GameState, reg?: ContentRegistry): boolean {
  return s.phase === 'world' && s.player.flags.prologue_completed === true
    && (!s.regionalEncounters?.active || s.regionalEncounters.active.stage === 'offered')
      && !s.combat && !s.practice && !s.pendingChoiceText && !s.festivals?.pending && s.journey?.status !== 'moving'
    && !dialogueFlags.some(key => s.player.flags[key]) && s.player.flags.horl_intro_stage !== 'referred'
    && !['visiting', 'guests'].includes(String(s.player.flags.preview_ailin_stage))
    && !reg?.nodes.tryGet(s.locationId)?.mapChoicesOnly;
}

function safeVenue(s: GameState, kind: FestivalActivityKind, minutes: number): boolean {
  if (!(kind === 'celebrate' ? publicNodes : inviteNodes).has(s.locationId)) return false;
  if (s.locationId === 'campus_canteen' || s.locationId === 'central_plaza') return s.player.flags.campus_restored === true;
  if (s.locationId === 'poplar_market') return s.player.flags.poplar_restored === true;
  if (s.locationId === 'region_study_room') return s.player.flags.campus_restored === true;
  if (s.locationId === 'dorm_hall' || s.locationId === 'dorm_hub') {
    return s.player.flags.campus_restored === true || s.dormLampFuelHours >= minutes / 60;
  }
  return true;
}

/** 和选项门槛共用，执行时重新核对日期、地点、人物与已完成记录。 */
export function festivalActivityReason(s: GameState, reg: ContentRegistry | undefined, request: FestivalActivityRequest): string | null {
  const t = (key: string, params?: Record<string, string | number>) => reg?.t(`festival.reason.${key}`, params) ?? key;
  if (!festivalFreeTime(s, reg)) return t('busy');
  const f = currentFestival(s.time);
  if (!f || f.id !== request.festivalId) return t('not_today');
  if (!safeVenue(s, request.kind, request.kind === 'date' ? f.dateMinutes : 30)) return t('venue');
  const now = getTimeOfDayMinutes(s.time);
  if (now < f.start || now >= f.end) return t('hours', { hours: festivalHours(f) });
  const record = s.festivals?.events[festivalKey(s.time, f.id)];
  if (request.kind === 'celebrate') return record?.celebratedAt !== undefined ? t('celebrated') : null;
  if (!f.dateMinutes) return t('no_date');
  if (record?.date) return t('dated', { name: reg?.npcs.tryGet(record.date.npcId)?.name ?? record.date.npcId });
  const id = request.npcId;
  if (!id || !(FESTIVAL_DATE_NPCS as readonly string[]).includes(id) || !reg?.npcs.tryGet(id)?.romanceable) return t('not_dateable');
  const npc = s.npcs[id];
  if (!npc?.met || isNpcPermanentlyRemoved(s, id) || npc.status !== 'normal') return t('unavailable');
  if (getNpcLocation(s, reg, id) !== s.locationId) return t('absent');
  if (isNpcSleeping(reg.npcs.tryGet(id), s.time)) return t('sleeping');
  if (s.partnerships?.betrayed.includes(id)) return t('betrayed');
  if ((s.partnerships?.cooldownUntil ?? 0) > s.time) return t('cooldown');
  const partner = s.partnerships?.partners[id];
  if (Object.keys(s.partnerships?.partners ?? {}).length && !partner) return t('exclusive');
  if (!partner && (npc.attitude ?? npc.affection) < 40) return t('attitude');
  return null;
}

export function prepareFestivalActivity(s: GameState, request: FestivalActivityRequest): PendingFestivalActivity {
  const activity = { festivalId: request.festivalId, kind: request.kind, npcId: request.npcId,
    key: festivalKey(s.time, request.festivalId), startedAt: s.time,
    wasPartner: !!(request.npcId && s.partnerships?.partners[request.npcId]) };
  (s.festivals ??= { noticed: [], events: {} }).pending = activity;
  return activity;
}

/** 使用开始时的年份和日期，守岁约会跨年也不会把奖励记到新一年。 */
export function completeFestivalActivity(s: GameState): PendingFestivalActivity | null {
  const p = s.festivals?.pending;
  if (!p || !s.festivals) return null;
  const record = s.festivals.events[p.key] ??= {};
  let completed = false;
  if (p.kind === 'celebrate' && record.celebratedAt === undefined) {
    record.celebratedAt = p.startedAt;
    completed = true;
  } else if (p.kind === 'date' && p.npcId && !record.date) {
    record.date = { npcId: p.npcId, startedAt: p.startedAt };
    completed = true;
  }
  delete s.festivals.pending;
  return completed ? p : null;
}
