import type { GameEngine } from '../core/GameEngine';
import type { GameState } from '../core/types';
import { UNIFIED_WORLD_NODES } from '../content/exploreMaps/worldGraph';
import { estimatePathMinutes } from '../core/systems/worldMap';
import { roadSite } from '../content/roads/definitions';
import { roadThreat } from '../core/systems/roadRules';
import { escapeHtml } from './Modals';

export function journeyHtml(engine: GameEngine, s: GameState): string {
  const j = s.journey;
  const options = `<div class="journey-options"><label>寻路 <select data-route-mode aria-label="寻路偏好" ${j?.status === 'moving' ? 'disabled' : ''}>
    <option value="fast" ${s.roads?.mode !== 'safe' ? 'selected' : ''}>用时最短</option><option value="safe" ${s.roads?.mode === 'safe' ? 'selected' : ''}>避开已知危险</option></select></label>
    <label><input type="checkbox" data-route-discover ${s.roads?.stopAtDiscoveries !== false ? 'checked' : ''} ${j?.status === 'moving' ? 'disabled' : ''}>首次发现时停下</label></div>`;
  if (!j) return options;
  const current = UNIFIED_WORLD_NODES.find(n => n.id === j.path[j.cursor]);
  const next = UNIFIED_WORLD_NODES.find(n => n.id === j.path[j.cursor + 1]);
  const dest = UNIFIED_WORLD_NODES.find(n => n.nodeId === j.targetNodeId);
  const label = next ? `行进：${current?.label ?? ''} → ${next.label}` : '已到达目的地';
  const site = roadSite(s.locationId);
  const risk = site ? roadThreat(s, site.id) <= 0 ? '此处威胁已受控制' : `泄漏魔力 ${['', '稀薄', '集中', '密集'][site.magic]} · 留意魔物活动` : '';
  let controls: string;
  if (j.status === 'encounter') {
    const name = engine.reg.t(engine.reg.enemies.get(j.enemyId!).nameKey);
    controls = `<p class="journey-warning">前方发现${escapeHtml(name)}。先确认退路，再决定是否交战。</p><div class="journey-controls">
      <button data-journey-response="fight">迎战</button>${j.enemyId === roadSite(j.encounterNodeId ?? '')?.guardian ? '<span>入口被盘踞，无法绕入室内</span>' : '<button data-journey-response="detour">绕开 · 15分钟</button>'}
      <button data-journey-response="withdraw">沿原路退回</button></div>`;
  } else if (j.status === 'combat') {
    controls = '<p>行程暂停，先应对当前战斗。</p>';
  } else if (j.status === 'moving') {
    controls = `<button type="button" class="journey-progress" data-journey-skip aria-label="完成当前路段">
      <span class="journey-fill" aria-hidden="true"></span><span>${escapeHtml(label)}</span><span class="journey-progress-meta">${current && next ? estimatePathMinutes(s, [current, next]) : 0}分钟 · 点击完成本段</span></button>
      <div class="journey-controls"><button data-journey-pause>在此停下</button></div>`;
  } else {
    controls = `<p>${j.reason === 'discovery' ? '发现了新的路边地点，可以留在这里探索，也可以继续。' : j.reason === 'interrupted' ? '路况或当前剧情发生变化，请确认后继续。' : '已暂停。可以整理物资，随后继续原来的行程。'}</p>
      <div class="journey-controls"><button data-journey-resume>继续前往${escapeHtml(dest?.label ?? '')}</button><button data-journey-cancel>结束行程，留在这里</button></div>`;
  }
  return `${options}<div class="journey-status" aria-live="polite"><div class="journey-heading"><strong>前往${escapeHtml(dest?.label ?? '')}</strong><span>${j.cursor} / ${j.path.length - 1}段${j.escorted ? ' · 护送队同行' : ''}</span></div>
    ${risk ? `<p class="journey-risk">${escapeHtml(risk)}</p>` : ''}${controls}</div>`;
}

/** 表现层只在每段播放结束时提交一步；保存、取消、切屏都不会预支后续路程。 */
export class JourneyView {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private sig = '';
  private host: HTMLElement | null = null;
  private generation = 0;
  constructor(private readonly engine: GameEngine, private readonly canAdvance: () => boolean) {}

  dispose(): void { this.cancelTimer(); this.sig = ''; this.host = null; }
  private cancelTimer(): void { this.generation++; if (this.timer !== null) clearTimeout(this.timer); this.timer = null; }

  render(host: HTMLElement, state: GameState, visible: boolean): void {
    if (host !== this.host) { this.dispose(); this.host = host; }
    host.hidden = !visible;
    if (!visible) { this.dispose(); host.innerHTML = ''; return; }
    const sig = JSON.stringify([state.runId, state.locationId, state.journey, state.roads?.mode, state.roads?.stopAtDiscoveries,
      state.player.flags, this.canAdvance()]);
    if (sig === this.sig) return;
    this.sig = sig;
    this.cancelTimer();
    host.innerHTML = journeyHtml(this.engine, state);
    host.querySelector<HTMLSelectElement>('[data-route-mode]')?.addEventListener('change', ev => {
      this.engine.dispatch({ type: 'SET_TRAVEL_OPTIONS', mode: (ev.target as HTMLSelectElement).value as 'fast' | 'safe' });
    });
    host.querySelector<HTMLInputElement>('[data-route-discover]')?.addEventListener('change', ev => {
      this.engine.dispatch({ type: 'SET_TRAVEL_OPTIONS', stopAtDiscoveries: (ev.target as HTMLInputElement).checked });
    });
    host.querySelector('[data-journey-pause]')?.addEventListener('click', () => this.engine.dispatch({ type: 'TRAVEL_PAUSE' }));
    host.querySelector('[data-journey-resume]')?.addEventListener('click', () => this.engine.dispatch({ type: 'TRAVEL_RESUME', deferred: true }));
    host.querySelector('[data-journey-cancel]')?.addEventListener('click', () => this.engine.dispatch({ type: 'TRAVEL_CANCEL' }));
    host.querySelectorAll<HTMLElement>('[data-journey-response]').forEach(btn => btn.addEventListener('click', () => {
      this.engine.dispatch({ type: 'TRAVEL_RESPONSE', response: btn.dataset.journeyResponse as 'fight' | 'detour' | 'withdraw' });
    }));
    const j = state.journey;
    if (j?.status !== 'moving') return;
    if (!this.canAdvance()) { host.querySelector('.journey-progress')?.classList.add('is-waiting'); return; }
    const from = UNIFIED_WORLD_NODES.find(n => n.id === j.path[j.cursor]);
    const to = UNIFIED_WORLD_NODES.find(n => n.id === j.path[j.cursor + 1]);
    const duration = Math.min(1700, 500 + (from && to ? estimatePathMinutes(state, [from, to]) : 5) * 40);
    const generation = this.generation, journeyId = j.id, cursor = j.cursor;
    const commit = () => {
      if (generation !== this.generation) return;
      this.cancelTimer();
      if (!host.isConnected || !this.canAdvance()) { this.sig = ''; return; }
      this.engine.dispatch({ type: 'TRAVEL_STEP', journeyId, cursor });
    };
    const progress = host.querySelector<HTMLElement>('.journey-progress');
    progress?.style.setProperty('--journey-duration', `${duration}ms`);
    progress?.addEventListener('click', commit, { once: true });
    this.timer = setTimeout(commit, duration);
  }
}
