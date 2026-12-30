import type { GameEngine } from '../core/GameEngine';
import type { I18nParams } from '../core/i18n';
import { brewReadings, circuitReadings, surveyReadings, type PracticeState } from '../core/systems/practice';
import { iconMarkup } from './components/Icon';
import { escapeHtml } from './Modals';
import './styles/explore/practice.css';

type Text = (key: string, params?: I18nParams) => string;
type Brew = Parameters<typeof brewReadings>[0];
type Circuit = Parameters<typeof circuitReadings>[0];
type Survey = Parameters<typeof surveyReadings>[0];

interface Display {
  title: string;
  aim: string;
  guide: string;
  board: string;
  feedback: string;
  warning: boolean;
}

function brewDisplay(p: Brew, t: Text): Display {
  const { actions, cuts, goal, yields, shortfall } = brewReadings(p);
  const { added, strength, heat } = p.mix;
  const cut = (peak: number) => t(peak === 3 ? 'brew.leaf' : 'brew.stem');
  const part = cuts[added] ? cut(cuts[added]) : '';
  const capacity = cuts.reduce((a, b) => a + b, 0);
  const gauge = (key: 'heat' | 'strength', max: number) => {
    const marks = Array.from({ length: max }, (_, i) =>
      `<i class="${i < p.mix[key] ? 'filled' : ''} ${i + 1 === goal[key] ? 'target' : ''}"></i>`).join('');
    return `<div class="prac-gauge is-${key}">
      <span>${t(`brew.${key}`)} <b>${p.mix[key]}</b></span>
      <span class="prac-track" aria-hidden="true">${marks}</span>
      <span>${t('brew.target', { n: goal[key] })}</span>
    </div>`;
  };
  const order = cuts.map((peak, i) => `<span class="${i < added ? 'used' : i === added ? 'current' : ''}">
    ${i + 1} · ${cut(peak)}${i < added ? ` ${t('brew.added')}` : i === added ? ` ${t('brew.next')}` : ''}
  </span>`).join('');
  const scale = yields.map((gain, i) => `<span class="${heat === i + 1 ? 'current' : ''}">
    <span>${i + 1}</span><b>${part ? `+${gain}` : '—'}</b></span>`).join('');
  const buttons = actions.map(({ input, next }, i) => {
    let label = t(`brew.${input}`, { part });
    let effect: string;
    if (input === 'add') {
      if (!part) label = t('brew.finished');
      effect = !part ? '—' : !heat ? t('brew.noFire') : t('brew.change', { strength: `+${yields[heat - 1]}`, heat: '−1' });
    } else if (input === 'water') effect = t('brew.change', { strength: '−1', heat: '−2' });
    else effect = t('brew.heatOnly', { heat: input === 'fire' ? '+2' : '−1' });
    return `<button type="button" data-input="${input}" data-key="${i + 1}" ${!next || shortfall > 0 ? 'disabled' : ''}>
      <kbd>${i + 1}</kbd><span><b>${label}</b><small>${effect}</small></span>
    </button>`;
  }).join('');
  let feedback: string;
  if (shortfall > 0) feedback = t('brew.short', { n: shortfall });
  else if (part) feedback = !heat ? t('brew.cold') : t('brew.preview', {
    part, gain: yields[heat - 1], need: goal.strength - strength,
  });
  else if (strength > goal.strength) feedback = t('brew.strong', { n: strength - goal.strength });
  else feedback = t(heat < goal.heat ? 'brew.hotter' : 'brew.cooler', { n: Math.abs(heat - goal.heat) });
  return {
    title: t('brew.title'), aim: t('brew.aim'), guide: `${t('brew.guide')} ${t('brew.reward')}`,
    board: `<div class="prac-gauges">${gauge('strength', capacity)}${gauge('heat', 5)}</div>
      <div class="prac-order">${t('brew.order')}${order}</div>
      <div class="prac-scale"><span><span>${t('brew.heat')}</span><b>${t('brew.row', { part })}</b></span>${scale}</div>
      <div class="prac-actions">${buttons}</div>`,
    feedback, warning: shortfall > 0,
  };
}

const WIRES = ['M24 24V0', 'M24 24H48', 'M24 24V48', 'M24 24H0'];
const CAPS = ['M18 3H30', 'M45 18V30', 'M18 45H30', 'M3 18V30'];
const DIRECTIONS = ['north', 'east', 'south', 'west'];
function circuitDisplay(p: Circuit, t: Text): Display {
  const { cells, width, outputs, load, limit, overloaded } = circuitReadings(p);
  const position = (i: number) => t('circuit.position', { r: Math.floor(i / width) + 1, c: i % width + 1 });
  const direction = (d: string) => t(`circuit.${d}`);
  const state = (lit: boolean) => t(lit ? 'circuit.on' : 'circuit.off');
  const symbol = (n: number) => t(n === 0 ? 'circuit.source' : `circuit.end${n}`);
  const tiles = cells.map(({ ports, terminal, lit, cost, open }, i) => {
    const fixed = terminal >= 0;
    const name = fixed ? `${symbol(terminal)} ${t('circuit.fixed')}` : `${t('circuit.turn')} ${cost > 1 ? t('circuit.heavy') : ''}`;
    const directions = DIRECTIONS.filter((_, d) => ports & (1 << d)).map(direction).join(' / ');
    const label = t('circuit.port', { position: position(i), name, directions, state: state(lit) });
    const path = WIRES.filter((_, d) => ports & (1 << d)).join('');
    const caps = CAPS.filter((_, d) => open & (1 << d)).join('');
    const content = `<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path d="${path}"/><rect x="21" y="21" width="6" height="6"/>
      ${caps ? `<path class="prac-break" d="${caps}"/>` : ''}</svg>
      ${fixed ? `<b>${symbol(terminal)}</b>` : cost > 1 ? `<b>${cost}</b>` : ''}`;
    const attr = `class="prac-tile ${lit ? 'live' : ''} ${cost > 1 ? 'heavy' : ''}" aria-label="${label}"`;
    return fixed ? `<span role="img" ${attr}>${content}</span>`
      : `<button type="button" data-input="turn:${i}" data-cell="${i}" ${attr}>${content}</button>`;
  }).join('');
  const branches = outputs.map((lit, i) => `<span class="${lit ? 'live' : ''}"><b>${symbol(i + 1)}</b> ${state(lit)}</span>`).join('');
  const gap = cells.findIndex(cell => cell.open);
  let feedback = t('circuit.ready');
  if (limit !== null && overloaded) feedback = t('circuit.overload', { n: load - limit });
  else if (gap >= 0) feedback = t('circuit.gap', {
    position: position(gap), direction: direction(DIRECTIONS.find((_, d) => cells[gap].open & (1 << d))!),
  });
  return {
    title: t(`circuit.${p.kind}`), aim: t(limit ? 'circuit.aimLimit' : 'circuit.aim'), guide: t('circuit.guide'),
    board: `<div class="prac-circuit">
      <div class="prac-grid" role="group" aria-label="${t('circuit.grid')}" data-cols="${width}" style="--cols:${width}">${tiles}</div>
      <div class="prac-legend">
        <strong>${t('circuit.endpoints', { n: outputs.filter(Boolean).length, total: outputs.length })}</strong>
        <div class="prac-branches">${branches}</div>
        ${limit === null ? '' : `<div class="prac-load ${overloaded ? 'warning' : ''}">
          <strong>${t('circuit.load')} ${load}</strong> ${t('circuit.limit', { n: limit })}</div>
          <span>${t('circuit.cost')}</span>`}
        <span>${t('circuit.trace')}</span>
      </div>
    </div>`,
    feedback, warning: overloaded,
  };
}

function surveyDisplay(p: Survey, t: Text): Display {
  const { origin, sites, clues, conflicts } = surveyReadings(p);
  const last = sites.findIndex(s => s.id === p.undo.at(-1));
  const lines = clues.map(({ ref, axis, greater }, i) => `<li class="${i === conflicts[last] ? 'warning' : ''}">
    <b>0${i + 1}</b> ${t(`survey.${axis}${greater ? 'More' : 'Less'}`, { ref: ref.label })}</li>`).join('');
  const reading = (axis: 'east' | 'north', value: number) =>
    value ? t(`survey.${axis}${value > 0 ? 'Pos' : 'Neg'}`, { n: Math.abs(value) }) : '0';
  const rows = sites.map((site, i) => {
    const east = reading('east', site.east), north = reading('north', site.north);
    const label = t('survey.reading', { site: site.label, east, north, range: site.range });
    return `<button type="button" data-input="site:${site.id}" data-key="${i + 1}" aria-label="${label}" ${p.undo.includes(site.id) ? 'disabled' : ''}>
      <span><kbd>${i + 1}</kbd>${escapeHtml(site.label)}</span><span>${east}</span><span>${north}</span><span>${site.range}</span>
    </button>`;
  }).join('');
  let feedback = t('survey.axis', { origin: origin.label });
  if (last >= 0) {
    const { axis, ref } = clues[conflicts[last]];
    const site = sites[last];
    const delta = site[axis] - ref[axis];
    feedback = t(delta === 0 ? 'survey.equal' : 'survey.wrong', {
      n: conflicts[last] + 1, site: site.label, ref: ref.label, axis: t(`survey.${axis}`),
      relation: t(`survey.${axis}${delta > 0 ? 'High' : 'Low'}`),
    });
  }
  return {
    title: t('survey.title', { origin: origin.label }), aim: t('survey.aim', { n: clues.length }), guide: t('survey.guide'),
    board: `<ol class="prac-clues">${lines}</ol>
      <div class="prac-sites"><div>${['site', 'east', 'north', 'range'].map(key => `<span>${t(`survey.${key}`)}</span>`).join('')}</div>${rows}</div>`,
    feedback, warning: last >= 0,
  };
}

function bindPractice(engine: GameEngine, root: HTMLElement): void {
  const show = (name: string, open: boolean) => {
    root.querySelector<HTMLElement>(`[data-pane="${name}"]`)!.hidden = !open;
    root.querySelector(`[data-toggle="${name}"]`)!.setAttribute('aria-expanded', String(open));
  };
  root.addEventListener('click', e => {
    const button = e.target instanceof Element ? e.target.closest('button') : null;
    if (!button || button.disabled) return;
    const { toggle, input } = button.dataset;
    if (toggle) show(toggle, button.getAttribute('aria-expanded') !== 'true');
    else if (input) {
      show('assist', false);
      engine.dispatch({ type: 'PRACTICE_INPUT', input, waitForText: true });
    }
  });
  root.addEventListener('keydown', e => {
    if (e.isComposing || e.altKey || e.shiftKey) return;
    const undo = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z';
    if ((e.ctrlKey || e.metaKey) && !undo) return;
    if (e.key === ' ' || e.key === 'Enter') {
      e.stopPropagation();
      if (e.repeat) e.preventDefault();
      return;
    }
    const cell = e.target instanceof HTMLButtonElement ? e.target.dataset.cell : undefined;
    if (cell !== undefined && e.key.startsWith('Arrow')) {
      e.stopPropagation();
      e.preventDefault();
      const width = Number(root.querySelector<HTMLElement>('[data-cols]')!.dataset.cols);
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowUp' ? -width : width;
      const count = root.querySelectorAll('.prac-tile').length;
      for (let i = Number(cell) + step; i >= 0 && i < count; i += step) {
        if (Math.abs(step) === 1 && Math.floor(i / width) !== Math.floor(Number(cell) / width)) break;
        const button = root.querySelector<HTMLButtonElement>(`[data-cell="${i}"]`);
        if (button) { button.focus(); break; }
      }
      return;
    }
    if (!undo && e.key !== 'Escape' && !/^[1-9]$/.test(e.key)) return;
    e.stopPropagation();
    e.preventDefault();
    if (e.repeat) return;
    if (e.key === 'Escape') {
      const expanded = root.querySelector<HTMLButtonElement>('[data-toggle][aria-expanded="true"]');
      if (expanded) { expanded.click(); expanded.focus(); return; }
    }
    const selector = undo ? '[data-input="undo"]' : e.key === 'Escape' ? '[data-input="cancel"]' : `[data-key="${e.key}"]`;
    const button = root.querySelector<HTMLButtonElement>(selector);
    if (!undo) button?.focus();
    button?.click();
  });
}

export function renderPractice(engine: GameEngine, host: HTMLElement, p: PracticeState): void {
  const t: Text = (key, params) => escapeHtml(engine.reg.t(`practice.${key}`, params));
  const view = p.kind === 'brew' ? brewDisplay(p, t) : p.kind === 'survey' ? surveyDisplay(p, t) : circuitDisplay(p, t);
  const id = `${p.kind}:${p.variant}:${p.choiceId}`;
  let root = host.querySelector<HTMLElement>('.prac-panel');
  const fresh = root?.dataset.puzzle !== id;
  if (!root || fresh) {
    const wire = p.kind === 'relay' || p.kind === 'tower';
    const icon = p.kind === 'brew' ? 'medkit' : p.kind === 'survey' ? 'distance_icon' : 'lamp';
    root = document.createElement('section');
    root.className = 'prac-panel';
    root.dataset.puzzle = id;
    root.innerHTML = `<header><h2>${iconMarkup({ name: icon, size: 19 })}${view.title}</h2>
      <button type="button" data-toggle="help" aria-expanded="false">${t('help')}</button>
      <button type="button" data-input="cancel">${t('cancel')}</button></header>
      <p class="prac-aim">${view.aim}</p>
      <div class="prac-notes" data-pane="help" hidden><p>${view.guide}</p><p>${t('pace')}</p><p>${t(wire ? 'wireKeys' : 'keys')}</p></div>
      <div class="prac-board"></div>
      <p class="prac-feedback" role="status" aria-live="polite" aria-atomic="true"></p>
      <footer><button type="button" data-input="undo">${t('undo')}</button>
        <button type="button" data-input="retry">${t('retry')}</button>
        <button type="button" data-toggle="assist" aria-expanded="false">${t('assist')}</button></footer>
      <div class="prac-notes" data-pane="assist" hidden><p>${t('cost')}</p>
        <button type="button" data-input="assist">${t('confirm')}</button></div>`;
    host.replaceChildren(root);
    bindPractice(engine, root);
  }
  const board = root.querySelector<HTMLElement>('.prac-board')!;
  const active = document.activeElement;
  const prior = active instanceof HTMLButtonElement && board.contains(active) ? active.dataset.input : undefined;
  board.innerHTML = view.board;
  const feedback = root.querySelector<HTMLElement>('.prac-feedback')!;
  feedback.classList.toggle('warning', view.warning);
  feedback.innerHTML = view.feedback;
  const undo = root.querySelector<HTMLButtonElement>('[data-input="undo"]')!;
  undo.disabled = !p.undo.length;
  if (fresh || prior || (active === undo && undo.disabled)) {
    const choices = Array.from(board.querySelectorAll<HTMLButtonElement>('button:enabled'));
    (choices.find(button => button.dataset.input === prior) ?? choices[0] ?? undo).focus({ preventScroll: true });
  }
}
