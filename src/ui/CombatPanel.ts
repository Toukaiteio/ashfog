import type { GameEngine } from '../core/GameEngine';
import { combatAttack, combatSpells, defendedDamage } from '../core/combat';
import type { CombatIntent, CombatPresentationStep, CombatState } from '../core/combat';
import { analysisLevel } from '../core/systems/npcEco';
import type { Command } from '../core/types';
import { combatPlaybackStatus, combatSummaryHtml, type CombatPlayback } from './CombatPlayback';
import { ICONS } from './icons';
import { escapeHtml } from './Modals';
import { ARCHETYPE_SPELLS } from '../core/systems/config';
import { isEquippedBroken } from '../core/equipment';

/** 意图框色调：攻击/蓄力暗锈红、逼近暖沙、失衡暗灰 */
const INTENT_ICON: Record<CombatIntent['kind'], keyof typeof ICONS> = {
  attack: 'intent_attack',
  charge: 'intent_charge',
  approach: 'intent_move',
  staggered: 'check',
};

type FeedbackTarget = 'enemy' | 'player';
type CombatCommand = Extract<Command, { type: 'COMBAT_ACTION' | 'COMBAT_SUPPORT' | 'COMBAT_COVER' }>;

/** 稳定的战斗舞台；状态、战报和反馈均按 CombatPlayback 已播放的步骤呈现。 */
export class CombatPanel {
  private root: HTMLElement | null = null;
  private subMenu: 'none' | 'item' | 'support' = 'none';
  private enemyId: string | null = null;
  private unsubscribePlayback: (() => void) | null = null;
  private readonly fragments = new Map<string, string>();
  private readonly feedbackTimers = new Set<number>();
  private readonly shakeTimers = new Map<FeedbackTarget, number>();

  constructor(private readonly engine: GameEngine, private readonly playback: CombatPlayback) {}

  mount(parent: HTMLElement): void {
    if (this.root?.isConnected) return;
    this.unmount();
    const el = document.createElement('div');
    el.id = 'combat-panel';
    el.className = 'combat-stage';
    // 只建立一次壳；血条、受击区和主操作在后续刷新中保持原节点。
    el.innerHTML = `
      <div class="combat-enemy-zone">
        <div class="combat-enemy-left">
          <div class="combat-enemy-row">
            <span class="combat-enemy-name"></span>
            <span class="combat-enemy-traits" data-combat-traits></span>
            <span class="combat-enemy-hp"></span>
          </div>
          <div class="combat-hp-track"><div class="combat-hp-ghost"></div><div class="combat-hp-fill"></div></div>
          <div data-combat-poise></div>
        </div>
        <div class="combat-intent" hidden>
          <div class="combat-intent-head"><span class="combat-intent-icon"></span><span class="combat-intent-title"></span></div>
          <div class="combat-intent-hint"></div>
        </div>
      </div>
      <div class="combat-situation">
        <span class="combat-situation-item" data-combat-distance>${ICONS.distance_icon}<span data-combat-distance-label></span></span>
        <span class="combat-situation-sep"></span>
        <span class="combat-situation-item" data-combat-fog></span>
      </div>
      <div class="combat-phase" data-combat-phase role="status" aria-live="polite" aria-atomic="true"></div>
      <div data-combat-summary tabindex="0"></div>
      <div class="combat-log" data-combat-log role="log" aria-live="polite" tabindex="0"></div>
      <div class="combat-dashboard">
        <div class="combat-player-bars">
          <div class="combat-player-bar">
            <span class="combat-bar-label" data-combat-hp-label></span>
            <div class="combat-bar-track"><span class="combat-bar-ghost" data-combat-hp-ghost></span><span class="combat-bar-fill is-hp" data-combat-hp-fill></span></div>
            <span class="combat-bar-num" data-combat-hp-number></span>
          </div>
          <div class="combat-player-bar">
            <span class="combat-bar-label" data-combat-aether-label></span>
            <div class="combat-bar-track"><span class="combat-bar-ghost" data-combat-aether-ghost></span><span class="combat-bar-fill is-aether" data-combat-aether-fill></span></div>
            <span class="combat-bar-num" data-combat-aether-number></span>
          </div>
          <span class="combat-coat-broken" hidden></span>
        </div>
        <div class="combat-noah-row" hidden></div>
        <div class="combat-cards">
          <button type="button" class="combat-card is-attack" data-combat-action="attack">
            <span class="combat-card-title"></span><span class="combat-card-effect"></span><span class="combat-card-tag"></span>
          </button>
          ${ARCHETYPE_SPELLS.filter(spell => spell.kind === 'active').map((_, index) => `
            <button type="button" class="combat-card is-spell" data-combat-action="spell" data-spell-index="${index}" hidden>
              <span class="combat-card-title"></span><span class="combat-card-effect"></span><span class="combat-card-tag"></span>
            </button>`).join('')}
          <button type="button" class="combat-card is-defend" data-combat-action="defend">
            <span class="combat-card-title"></span><span class="combat-card-effect"></span><span class="combat-card-tag"></span>
          </button>
        </div>
        <div class="combat-aux">
          <button type="button" class="combat-aux-btn" data-open-sub="item" aria-expanded="false"></button>
          <button type="button" class="combat-aux-btn" data-combat-action="retreat"></button>
          <button type="button" class="combat-aux-btn is-noah" data-open-support aria-expanded="false" hidden></button>
          <button type="button" class="combat-aux-btn is-cover" data-combat-cover hidden></button>
        </div>
        <div class="combat-sublist" data-submenu="support" hidden>
          <button type="button" class="combat-sub-btn" data-support="mana"><span data-support-label></span><span class="combat-sub-meta"></span></button>
          <button type="button" class="combat-sub-btn" data-support="distract"><span data-support-label></span><span class="combat-sub-meta"></span></button>
        </div>
        <div class="combat-sublist" data-submenu="item" hidden></div>
      </div>
    `;
    parent.parentElement?.insertBefore(el, parent);
    this.root = el;
    el.addEventListener('click', this.handleClick);
    this.unsubscribePlayback = this.playback.subscribe((step) => {
      // App 先刷新两个战斗界面，再通知此订阅，浮字始终附着于已更新的稳定锚点。
      if (step) this.playStep(step);
      else if (!this.playback.sequence) this.clearFeedback();
    });
  }

  unmount(): void {
    this.unsubscribePlayback?.();
    this.unsubscribePlayback = null;
    this.clearFeedback();
    this.root?.removeEventListener('click', this.handleClick);
    this.root?.remove();
    this.root = null;
    this.subMenu = 'none';
    this.enemyId = null;
    this.fragments.clear();
  }

  private readonly handleClick = (event: MouseEvent): void => {
    if (!this.root || this.playback.busy || !(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>('button');
    if (!button || !this.root.contains(button) || button.disabled || !this.playback.getState().combat) return;
    if (button.dataset.openSub === 'item') {
      this.subMenu = this.subMenu === 'item' ? 'none' : 'item';
      this.render();
      return;
    }
    if (button.hasAttribute('data-open-support')) {
      this.subMenu = this.subMenu === 'support' ? 'none' : 'support';
      this.render();
      return;
    }

    let command: CombatCommand | null = null;
    const action = button.dataset.combatAction;
    if (action === 'attack' || action === 'defend' || action === 'retreat') {
      command = { type: 'COMBAT_ACTION', action };
    } else if (action === 'spell' && button.dataset.spellId) {
      command = { type: 'COMBAT_ACTION', action: 'spell', spellId: button.dataset.spellId };
    } else if (button.dataset.useItem) {
      command = { type: 'COMBAT_ACTION', action: 'item', itemId: button.dataset.useItem };
    } else if (button.dataset.support === 'mana' || button.dataset.support === 'distract') {
      command = { type: 'COMBAT_SUPPORT', kind: button.dataset.support };
    } else if (button.hasAttribute('data-combat-cover')) {
      command = { type: 'COMBAT_COVER' };
    }
    if (command) {
      const accepted = this.playback.submit(command);
      if (accepted) this.subMenu = 'none';
      this.render();
    }
  };

  private clearFeedback(): void {
    this.feedbackTimers.forEach((timer) => window.clearTimeout(timer));
    this.feedbackTimers.clear();
    this.shakeTimers.clear();
    this.root?.querySelectorAll('.is-hit').forEach((el) => el.classList.remove('is-hit'));
    this.root?.querySelectorAll('.combat-float-text').forEach((el) => el.remove());
  }

  private feedbackTimeout(fn: () => void, delay: number): number {
    const timer = window.setTimeout(() => {
      this.feedbackTimers.delete(timer);
      fn();
    }, delay);
    this.feedbackTimers.add(timer);
    return timer;
  }

  private shake(target: FeedbackTarget): void {
    const zone = this.root?.querySelector<HTMLElement>(target === 'enemy' ? '.combat-enemy-zone' : '.combat-dashboard');
    if (!zone) return;
    const previous = this.shakeTimers.get(target);
    if (previous !== undefined) {
      window.clearTimeout(previous);
      this.feedbackTimers.delete(previous);
    }
    zone.classList.remove('is-hit');
    void zone.offsetWidth;
    zone.classList.add('is-hit');
    const timer = this.feedbackTimeout(() => {
      zone.classList.remove('is-hit');
      this.shakeTimers.delete(target);
    }, 200);
    this.shakeTimers.set(target, timer);
  }

  private float(target: FeedbackTarget, text: string, tone: 'loss' | 'gain' | 'mana' | 'neutral'): void {
    const anchor = this.root?.querySelector<HTMLElement>(target === 'enemy' ? '.combat-enemy-zone' : '.combat-player-bars');
    if (!anchor) return;
    const lane = anchor.querySelectorAll('.combat-float-text').length;
    const el = document.createElement('span');
    el.className = `combat-float-text is-${tone}`;
    el.style.top = `${-4 + lane * 20}px`;
    el.textContent = text;
    anchor.appendChild(el);
    this.feedbackTimeout(() => el.remove(), 1200);
  }

  private deltaFloat(target: FeedbackTarget, delta: number, tone: 'loss' | 'gain' | 'mana' | 'neutral', label = ''): void {
    const value = Number(delta.toFixed(2));
    if (!Number.isFinite(value) || value === 0) return;
    this.float(target, `${value > 0 ? '+' : ''}${value}${label ? ` ${label}` : ''}`, tone);
  }

  private playStep(step: CombatPresentationStep): void {
    if (!this.root || step.after.combat.enemyId !== this.enemyId) return;
    if (document.documentElement.dataset.motion === 'off' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const enemyHp = step.after.combat.hp - step.before.combat.hp;
    const playerHp = (step.after.stats.hp ?? 0) - (step.before.stats.hp ?? 0);
    const mana = (step.after.stats.aether ?? 0) - (step.before.stats.aether ?? 0);
    const poise = step.after.combat.poise - step.before.combat.poise;
    const shakes = new Set<FeedbackTarget>();
    if (enemyHp < 0) shakes.add('enemy');
    if (playerHp < 0) shakes.add('player');
    this.deltaFloat('enemy', enemyHp, enemyHp < 0 ? 'loss' : 'gain');
    this.deltaFloat('player', playerHp, playerHp < 0 ? 'loss' : 'gain', this.engine.reg.t('stat.hp.short'));
    this.deltaFloat('player', mana, 'mana', this.engine.reg.t('stat.aether.short'));
    const level = analysisLevel(this.playback.getState().enemyAnalysis[step.after.combat.enemyId]);
    if (poise < 0 && level >= 1) this.deltaFloat('enemy', poise, 'neutral', this.engine.reg.t('explore.combat.poise_label'));

    const shown = new Set<string>();
    for (const feedback of step.feedback) {
      if (feedback.shake && (feedback.shake !== 'player' || playerHp < 0)) shakes.add(feedback.shake);
      const text = feedback.float?.trim();
      // 数字全部由快照差值生成，避免过量伤害、法术或破绽提示重复/失真。
      if (!text || /\d/.test(text)) continue;
      const target = feedback.shake ?? (step.phase === 'enemy' ? 'player' : 'enemy');
      const key = `${target}:${text}`;
      if (shown.has(key)) continue;
      shown.add(key);
      this.float(target, text, 'neutral');
    }
    shakes.forEach((target) => this.shake(target));
  }

  private setText(selector: string, text: string): void {
    const el = this.root?.querySelector<HTMLElement>(selector);
    if (el && el.textContent !== text) el.textContent = text;
  }

  private setFragment(selector: string, html: string): boolean {
    const el = this.root?.querySelector<HTMLElement>(selector);
    if (!el || this.fragments.get(selector) === html) return false;
    el.innerHTML = html;
    this.fragments.set(selector, html);
    return true;
  }

  private setHidden(selector: string, hidden: boolean): void {
    const el = this.root?.querySelector<HTMLElement>(selector);
    if (el) el.hidden = hidden;
  }

  private setWidth(selector: string, value: number): void {
    const el = this.root?.querySelector<HTMLElement>(selector);
    if (el) el.style.width = `${Math.max(0, Math.min(100, value))}%`;
  }

  private renderIntent(intent: CombatIntent | null, analysis: number): void {
    this.setHidden('.combat-intent', !intent);
    if (!intent) return;
    const reg = this.engine.reg;
    const box = this.root?.querySelector<HTMLElement>('.combat-intent');
    if (box) box.className = `combat-intent is-${intent.kind}`;
    const damage = defendedDamage(this.playback.getState(), intent.damage ?? 0);
    let hint: string;
    if (analysis < 2 && (intent.kind === 'attack' || intent.kind === 'charge')) hint = reg.t('explore.combat.unknown_damage');
    else if (intent.kind === 'attack') hint = reg.t('explore.combat.intent_attack_hint', { damage });
    else if (intent.kind === 'charge') hint = reg.t('explore.combat.intent_charge_hint', { damage });
    else if (intent.kind === 'approach') hint = reg.t('explore.combat.intent_approach_hint');
    else hint = reg.t('explore.combat.intent_staggered_hint');
    this.setFragment('.combat-intent-icon', ICONS[INTENT_ICON[intent.kind]]);
    this.setText('.combat-intent-title', `${reg.t('explore.combat.intent_title')} · ${intent.label}`);
    this.setText('.combat-intent-hint', hint);
  }

  private poiseHtml(c: CombatState): string {
    const reg = this.engine.reg;
    if (c.staggered) return `<div class="combat-staggered">${escapeHtml(reg.t('explore.combat.staggered_label'))}</div>`;
    const cells: string[] = [];
    for (let i = 0; i < c.maxPoise; i++) {
      cells.push(`<span class="combat-poise-cell${i < c.poise ? ' is-full' : ''}"></span>`);
    }
    return `<div class="combat-poise"><span class="combat-poise-label">${escapeHtml(reg.t('explore.combat.poise_label'))}</span>${cells.join('')}</div>`;
  }

  render(): void {
    const s = this.playback.getState();
    const c = s.combat;
    if (!c || !this.root) {
      this.unmount();
      return;
    }
    if (c.enemyId !== this.enemyId) {
      this.clearFeedback();
      this.subMenu = 'none';
      this.enemyId = c.enemyId;
    }
    const reg = this.engine.reg;
    const busy = this.playback.busy;
    const sequence = this.playback.sequence;
    const sameEncounter = sequence?.before.combat.enemyId === c.enemyId;
    const actionState = busy && sameEncounter && sequence ? sequence.before.combat : c;
    const spells = combatSpells(s, c);
    const { damage, knockback } = combatAttack(s, c, reg);
    const aether = s.stats.aether ?? 0;
    const hp = s.stats.hp ?? 0;
    const noahCompanion = actionState.noahSupportCooldown >= 0;
    const supportReady = noahCompanion && c.noahSupportCooldown === 0;
    if (!supportReady && this.subMenu === 'support') this.subMenu = 'none';
    const coverVisible = noahCompanion && actionState.intent?.kind === 'charge';
    const coatBroken = Boolean(s.equipment?.outerwear && isEquippedBroken(s.equipment.outerwear));
    this.root.querySelector<HTMLElement>('.combat-cards')!.dataset.spells = String(spells.length);

    this.root.setAttribute('aria-busy', String(busy));
    const analysis = analysisLevel(s.enemyAnalysis[c.enemyId]);
    this.setText('.combat-enemy-name', reg.t(c.nameKey));
    this.setText('.combat-enemy-hp', analysis >= 1 ? `${c.hp} / ${c.maxHp}` : '??');
    this.setFragment('[data-combat-traits]', c.traitKeys.map((key) => `<span class="combat-trait">${escapeHtml(reg.t(key))}</span>`).join(''));
    const pct = c.maxHp > 0 ? (c.hp / c.maxHp) * 100 : 0;
    this.setWidth('.combat-hp-fill', pct);
    this.setWidth('.combat-hp-ghost', pct);
    this.setFragment('[data-combat-poise]', analysis >= 1 ? this.poiseHtml(c) : escapeHtml(reg.t('explore.combat.unknown_poise')));
    this.renderIntent(c.intent, analysis);
    const distance = this.root.querySelector<HTMLElement>('[data-combat-distance]');
    if (distance) distance.className = `combat-situation-item is-${c.distance}`;
    this.setText('[data-combat-distance-label]', reg.t(c.distance === 'far' ? 'explore.combat.distance_far' : 'explore.combat.distance_close'));
    this.setText('[data-combat-fog]', reg.t('explore.combat.fog_meter', { count: c.fogCounter, max: c.fogCounterMax }));

    const status = combatPlaybackStatus(this.engine, this.playback);
    this.setText('[data-combat-phase]', status);
    const summary = sameEncounter ? combatSummaryHtml(this.engine, this.playback) : '';
    this.setFragment('[data-combat-summary]', summary);
    const steps = sameEncounter ? this.playback.steps : [];
    const lines = steps.length ? steps.flatMap((step) => step.logs) : c.log;
    const log = this.root.querySelector<HTMLElement>('[data-combat-log]');
    const followLog = !log || log.scrollHeight - log.scrollTop - log.clientHeight <= 16;
    const logChanged = this.setFragment('[data-combat-log]', lines.map((line, index) => `<div class="combat-log-line${index === lines.length - 1 ? ' is-latest' : ''}">${escapeHtml(line)}</div>`).join(''));
    if (logChanged && log && followLog) log.scrollTop = log.scrollHeight;

    this.setText('[data-combat-hp-label]', reg.t('stat.hp.short'));
    this.setText('[data-combat-aether-label]', reg.t('stat.aether.short'));
    this.setText('[data-combat-hp-number]', `${hp}/100`);
    this.setText('[data-combat-aether-number]', `${aether}/100`);
    this.setWidth('[data-combat-hp-fill]', hp);
    this.setWidth('[data-combat-hp-ghost]', hp);
    this.setWidth('[data-combat-aether-fill]', aether);
    this.setWidth('[data-combat-aether-ghost]', aether);
    this.setHidden('.combat-coat-broken', !coatBroken);
    this.setText('.combat-coat-broken', reg.t('explore.combat.coat_broken_tag'));
    this.setHidden('.combat-noah-row', !noahCompanion);
    this.setText('.combat-noah-row', supportReady ? reg.t('explore.combat.noah_ready') : reg.t('explore.combat.noah_cooldown', { rounds: c.noahSupportCooldown }));

    this.setText('.is-attack .combat-card-title', reg.t('explore.combat.attack'));
    this.setText('.is-attack .combat-card-effect', reg.t('explore.combat.attack_effect', { min: damage.min, max: damage.max }));
    this.setText('.is-attack .combat-card-tag', reg.t(knockback ? 'explore.combat.attack_knockback' : 'explore.combat.attack_cost'));
    this.root.querySelector('.is-attack .combat-card-tag')?.classList.toggle('is-knockback', knockback);
    this.root.querySelectorAll<HTMLButtonElement>('[data-spell-index]').forEach((button, index) => {
      const spell = spells[index];
      button.hidden = !spell;
      if (!spell) {
        delete button.dataset.spellId;
        return;
      }
      button.dataset.spellId = spell.id;
      const selector = `[data-spell-index="${index}"]`;
      this.setText(`${selector} .combat-card-title`, spell.name);
      const effect = spell.damage
        ? reg.t('explore.combat.spell_effect', { min: spell.damage.min, max: spell.damage.max })
        : reg.t(spell.risky ? 'explore.combat.spell_risky' : 'explore.combat.ward');
      this.setText(`${selector} .combat-card-effect`, effect);
      const hints = [reg.t(spell.disabled ? 'explore.combat.mp_short' : 'explore.combat.mp_use', { cost: spell.cost })];
      if (spell.interrupts && !spell.disabled) hints.push(reg.t('explore.combat.spell_interrupt'));
      if (spell.poiseLoss) hints.push(reg.t('explore.combat.poise_loss', { value: spell.poiseLoss }));
      this.setText(`${selector} .combat-card-tag`, hints.join(' · '));
      button.querySelector('.combat-card-effect')?.classList.toggle('is-risky', spell.risky);
      button.querySelector('.combat-card-tag')?.classList.toggle('is-interrupt', spell.interrupts && !spell.disabled);
    });
    this.setText('.is-defend .combat-card-title', reg.t('explore.combat.defend'));
    this.setText('.is-defend .combat-card-effect', reg.t('explore.combat.defend_effect'));
    this.setText('.is-defend .combat-card-tag', c.intent?.kind === 'attack' ? reg.t('explore.combat.defend_parry') : '');
    this.root.querySelector('.is-defend .combat-card-tag')?.classList.toggle('is-parry', c.intent?.kind === 'attack');
    this.setText('[data-open-sub="item"]', reg.t('explore.combat.aux_item'));
    this.setText('[data-combat-action="retreat"]', reg.t(c.staggered ? 'explore.combat.retreat_safe' : 'explore.combat.retreat_normal'));
    this.root.querySelector('[data-combat-action="retreat"]')?.classList.toggle('is-safe', c.staggered);
    this.setHidden('[data-open-support]', !noahCompanion);
    this.setHidden('[data-combat-cover]', !coverVisible);
    this.setText('[data-open-support]', reg.t('explore.combat.noah_support'));
    this.setText('[data-combat-cover]', reg.t('explore.combat.noah_cover'));
    this.setText('[data-support="mana"] [data-support-label]', reg.t('explore.combat.noah_mana'));
    this.setText('[data-support="mana"] .combat-sub-meta', reg.t('explore.combat.noah_mana_hint'));
    this.setText('[data-support="distract"] [data-support-label]', reg.t('explore.combat.noah_distract'));
    this.setText('[data-support="distract"] .combat-sub-meta', reg.t('explore.combat.noah_distract_hint'));

    this.setHidden('[data-submenu="support"]', this.subMenu !== 'support' || !noahCompanion);
    this.setHidden('[data-submenu="item"]', this.subMenu !== 'item');
    this.root.querySelector('[data-open-sub="item"]')?.setAttribute('aria-expanded', String(this.subMenu === 'item'));
    this.root.querySelector('[data-open-support]')?.setAttribute('aria-expanded', String(this.subMenu === 'support'));
    const itemHtml = Object.entries(s.inventory)
      .filter(([id, count]) => count > 0 && (reg.items.tryGet(id)?.useEffects?.length ?? 0) > 0)
      .map(([id, count]) => `<button type="button" class="combat-sub-btn" data-use-item="${escapeHtml(id)}"><span>${escapeHtml(reg.t(reg.items.get(id).nameKey))} ×${count}</span><span class="combat-sub-meta">${escapeHtml(reg.t('explore.combat.use_item'))}</span></button>`)
      .join('');
    this.setFragment('[data-submenu="item"]', itemHtml);
    this.root.querySelectorAll<HTMLButtonElement>('button').forEach((button) => {
      const index = button.dataset.spellIndex;
      button.disabled = busy || (index !== undefined && (spells[Number(index)]?.disabled ?? true));
    });
    const supportButton = this.root.querySelector<HTMLButtonElement>('[data-open-support]');
    if (supportButton) supportButton.disabled = busy || (!supportReady && this.subMenu !== 'support');
    this.root.querySelectorAll<HTMLButtonElement>('[data-support]').forEach((button) => { button.disabled = busy || !supportReady; });
  }
}
