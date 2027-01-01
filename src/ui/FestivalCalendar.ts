import type { GameEngine } from '../core/GameEngine';
import type { GameState } from '../core/types';
import type { ContentRegistry } from '../core/Registry';
import { calendarDate } from '../core/calendar';
import { currentFestival, festivalHours, upcomingFestivals } from '../core/systems/festivals';
import { escapeHtml, type ModalHost } from './Modals';

export function renderCalendarTimeHtml(reg: ContentRegistry, state: GameState): string {
  const d = calendarDate(state.time);
  const festival = currentFestival(state.time);
  return `<span class="calendar-date">${escapeHtml(reg.t('festival.calendar.short_date', { month: d.month, day: d.day }))}</span>
    ${festival ? `<span class="top-festival">${escapeHtml(reg.t(`festival.${festival.id}.name`))}</span>` : ''}`;
}

export function renderFestivalCalendarHtml(reg: ContentRegistry, state: GameState): string {
  const d = calendarDate(state.time);
  const cards = upcomingFestivals(state.time).map(f => {
    const record = state.festivals?.events[`${f.year}:${f.id}`];
    const statuses = [
      ...(record?.celebratedAt !== undefined ? [reg.t('festival.calendar.celebrated')] : []),
      ...(record?.date ? [reg.t('festival.calendar.dated', { name: reg.npcs.tryGet(record.date.npcId)?.name ?? record.date.npcId })] : []),
    ];
    return `<article class="festival-card${f.daysAway === 0 ? ' is-today' : ''}" data-festival="${f.id}">
      <div class="festival-card-head"><h3>${escapeHtml(reg.t(`festival.${f.id}.name`))}</h3>
        <span>${escapeHtml(f.daysAway === 0 ? reg.t('festival.calendar.today') : reg.t('festival.calendar.after_days', { days: f.daysAway }))}</span></div>
      <p class="festival-date">${escapeHtml(reg.t('festival.calendar.event_date', f))} · ${escapeHtml(festivalHours(f))}</p>
      <p>${escapeHtml(reg.t(`festival.${f.id}.desc`))}</p>
      <p class="festival-kind">${escapeHtml(reg.t(`festival.calendar.${f.dateMinutes ? 'date_available' : 'celebration_only'}`, { minutes: f.dateMinutes }))}</p>
      ${statuses.map(text => `<p class="festival-completed">${escapeHtml(text)}</p>`).join('')}
    </article>`;
  }).join('');
  return `<div class="calendar-current"><strong>${escapeHtml(reg.t('festival.calendar.date', { year: d.year, month: d.month, day: d.day }))}</strong>
      <span>${escapeHtml(reg.t('festival.calendar.game_day', { day: d.gameDay }))}</span></div>
    ${state.festivals?.pending ? `<p class="festival-pending">${escapeHtml(reg.t('festival.calendar.pending'))}</p>` : ''}
    <h3 class="festival-section-title">${escapeHtml(reg.t('festival.calendar.upcoming'))}</h3>
    <div class="festival-list">${cards}</div>
    <p class="festival-help">${escapeHtml(reg.t('festival.calendar.rules'))}</p>
    <p class="festival-help">${escapeHtml(reg.t('festival.calendar.venues'))}</p>
    <p class="festival-help">${escapeHtml(reg.t('festival.calendar.epoch'))}</p>`;
}

export function openFestivalCalendar(host: ModalHost, engine: GameEngine): void {
  host.openModal((body, close) => {
    body.classList.add('is-calendar-modal');
    const reg = engine.reg;
    body.innerHTML = `<header class="modal-head"><h2 id="festival-calendar-title">${escapeHtml(reg.t('festival.calendar.title'))}</h2>
      <button type="button" class="modal-close-btn" aria-label="${escapeHtml(reg.t('ui.menu.close'))}">×</button></header><div data-calendar-content></div>`;
    body.setAttribute('aria-labelledby', 'festival-calendar-title');
    body.querySelector('button')!.addEventListener('click', close);
    const content = body.querySelector<HTMLElement>('[data-calendar-content]')!;
    const render = () => { content.innerHTML = renderFestivalCalendarHtml(reg, engine.store.getState()); };
    render();
    const unsubscribe = engine.store.subscribe(render);
    const observer = new MutationObserver(() => {
      if (!body.isConnected) { unsubscribe(); observer.disconnect(); }
    });
    observer.observe(document.body, { childList: true });
    body.querySelector('button')!.focus();
  });
}
