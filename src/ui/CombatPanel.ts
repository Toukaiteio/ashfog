import type { GameEngine } from '../core/GameEngine';
import { COMBAT_SPELLS, type CombatIntent } from '../core/combat';
import { ICONS } from './icons';
import { escapeHtml } from './Modals';

/** 意图框色调：攻击/蓄力暗锈红、逼近暖沙、失衡暗灰 */
const INTENT_ICON: Record<CombatIntent['kind'], keyof typeof ICONS> = {
  attack: 'intent_attack',
  charge: 'intent_charge',
  approach: 'intent_move',
  staggered: 'check',
};

/**
 * 回合制战斗舞台（上下对峙结构，无外框包裹）：
 * - 顶部敌方压迫区：名称+特性+血量 / 8px 延迟残影血条 / 破绽格 / 右侧意图框
 * - 中部态势带与最近战报（最新霜白、上一条降暗）
 * - 底部生命/魔力条（剔除饱食与水分）+ 3 张左色条主战卡 + 紧凑辅助行
 * 受击微震与跳字由 COMBAT_FEEDBACK 事件驱动（纯 CSS 动画）。
 */
export class CombatPanel {
  private root: HTMLElement | null = null;
  private subMenu: 'none' | 'item' = 'none';
  private lastRound = -1;
  private floatTimers: number[] = [];

  constructor(private readonly engine: GameEngine) {}

  mount(parent: HTMLElement): void {
    if (this.root && this.root.isConnected) return;
    const el = document.createElement('div');
    el.id = 'combat-panel';
    el.className = 'combat-stage';
    // 插入到选项区上方
    parent.parentElement?.insertBefore(el, parent);
    this.root = el;
    this.subMenu = 'none';
    this.lastRound = -1;
    this.engine.bus.on('COMBAT_FEEDBACK', (p) => this.playFeedback(p));
  }

  unmount(): void {
    this.root?.remove();
    this.root = null;
    this.subMenu = 'none';
    this.lastRound = -1;
    this.floatTimers.forEach((t) => window.clearTimeout(t));
    this.floatTimers = [];
  }

  /** 受击微震 + 极简跳字 + 联动音效（音效由 SoundManager 的 bus 订阅统一处理） */
  private playFeedback(p: { shake?: 'enemy' | 'player'; float?: string }): void {
    if (!this.root) return;
    if (p.shake) {
      const zone = p.shake === 'enemy' ? this.root.querySelector('.combat-enemy-zone') : this.root.querySelector('.combat-dashboard');
      if (zone) {
        zone.classList.remove('is-hit');
        void (zone as HTMLElement).offsetWidth;
        zone.classList.add('is-hit');
        window.setTimeout(() => zone.classList.remove('is-hit'), 200);
      }
    }
    if (p.float) {
      const anchor = this.root.querySelector('.combat-enemy-zone');
      if (anchor) {
        const float = document.createElement('span');
        float.className = 'combat-float-text';
        float.textContent = p.float;
        anchor.appendChild(float);
        const timer = window.setTimeout(() => float.remove(), 600);
        this.floatTimers.push(timer);
      }
    }
  }

  private intentBoxHtml(intent: CombatIntent | null, reg: GameEngine['reg']): string {
    if (!intent) return '';
    const icon = INTENT_ICON[intent.kind];
    let hint = '';
    if (intent.kind === 'attack') hint = reg.t('explore.combat.intent_attack_hint', { damage: intent.damage ?? 0 });
    else if (intent.kind === 'charge') hint = reg.t('explore.combat.intent_charge_hint', { damage: intent.damage ?? 0 });
    else if (intent.kind === 'approach') hint = reg.t('explore.combat.intent_approach_hint');
    else hint = reg.t('explore.combat.intent_staggered_hint');
    return `<div class="combat-intent is-${intent.kind}">
      <div class="combat-intent-head"><span class="combat-intent-icon">${ICONS[icon]}</span><span class="combat-intent-title">${escapeHtml(reg.t('explore.combat.intent_title'))} · ${escapeHtml(intent.label)}</span></div>
      <div class="combat-intent-hint">${escapeHtml(hint)}</div>
    </div>`;
  }

  private poiseHtml(c: NonNullable<ReturnType<GameEngine['store']['getState']>['combat']>, reg: GameEngine['reg']): string {
    if (c.staggered) {
      return `<div class="combat-staggered">${escapeHtml(reg.t('explore.combat.staggered_label'))}</div>`;
    }
    const cells: string[] = [];
    for (let i = 0; i < c.maxPoise; i++) {
      cells.push(`<span class="combat-poise-cell${i < c.poise ? ' is-full' : ''}"></span>`);
    }
    return `<div class="combat-poise"><span class="combat-poise-label">${escapeHtml(reg.t('explore.combat.poise_label'))}</span>${cells.join('')}</div>`;
  }

  render(): void {
    const c = this.engine.store.getState().combat;
    if (!c || !this.root) {
      this.unmount();
      return;
    }
    const reg = this.engine.reg;
    const s = this.engine.store.getState();
    const pct = Math.max(0, Math.min(100, Math.round((c.hp / c.maxHp) * 100)));
    if (c.round !== this.lastRound) {
      if (c.round <= 1) this.subMenu = 'none';
      this.lastRound = c.round;
    }

    const spellId = COMBAT_SPELLS.glimmer_bolt.id;
    const hasBolt = (s.learnedSpells ?? []).includes(spellId);
    const spell = COMBAT_SPELLS.glimmer_bolt;
    const aether = s.stats.aether ?? 0;
    const hp = s.stats.hp ?? 0;
    const noahCompanion = c.noahSupportCooldown >= 0;
    const coatBroken = s.equipment?.outerwear && s.equipment.outerwear.durability <= 25;
    const hasPolearm = s.equipment?.hand?.itemId === 'wooden_stick';
    const knockback = hasPolearm && c.distance === 'close';
    const spellRisky = c.distance === 'close' && !c.staggered;
    const spellCanInterrupt = c.intent?.kind === 'charge' && c.fogCreature;

    const usableItems = Object.entries(s.inventory)
      .filter(([id, n]) => n > 0 && (reg.items.tryGet(id)?.useEffects?.length ?? 0) > 0)
      .map(([id, n]) => {
        const item = reg.items.get(id);
        return { id, name: reg.t(item.nameKey), count: n };
      });

    let subHtml = '';
    if (this.subMenu === 'item') {
      const itemBtns = usableItems
        .map((it) => `<button type="button" class="combat-sub-btn" data-use-item="${escapeHtml(it.id)}"><span>${escapeHtml(it.name)} ×${it.count}</span><span class="combat-sub-meta">${escapeHtml(reg.t('explore.combat.use_item'))}</span></button>`)
        .join('');
      subHtml = `<div class="combat-sublist" data-submenu="item">${itemBtns}</div>`;
    }

    const logHtml = c.log.slice(-3)
      .map((line, idx, arr) => `<div class="combat-log-line${idx === arr.length - 1 ? ' is-latest' : ''}">${escapeHtml(line)}</div>`)
      .join('');
    const traits = c.traitKeys.map((tk) => `<span class="combat-trait">${escapeHtml(reg.t(tk))}</span>`).join('');

    // 诺亚辅助行动作
    const supportReady = noahCompanion && c.noahSupportCooldown === 0;
    const coverVisible = noahCompanion && (c.intent?.kind === 'charge');
    const noahStatus = !noahCompanion
      ? ''
      : supportReady
        ? escapeHtml(reg.t('explore.combat.noah_ready'))
        : escapeHtml(reg.t('explore.combat.noah_cooldown', { rounds: c.noahSupportCooldown }));

    this.root.innerHTML = `
      <div class="combat-enemy-zone">
        <div class="combat-enemy-left">
          <div class="combat-enemy-row">
            <span class="combat-enemy-name">${escapeHtml(reg.t(c.nameKey))}</span>
            ${traits}
            <span class="combat-enemy-hp">${c.hp} / ${c.maxHp}</span>
          </div>
          <div class="combat-hp-track"><div class="combat-hp-ghost" style="width:${pct}%"></div><div class="combat-hp-fill" style="width:${pct}%"></div></div>
          ${this.poiseHtml(c, reg)}
        </div>
        ${this.intentBoxHtml(c.intent, reg)}
      </div>
      <div class="combat-situation">
        <span class="combat-situation-item is-${c.distance}">${ICONS.distance_icon}<span>${escapeHtml(reg.t(c.distance === 'far' ? 'explore.combat.distance_far' : 'explore.combat.distance_close'))}</span></span>
        <span class="combat-situation-sep"></span>
        <span class="combat-situation-item">${escapeHtml(reg.t('explore.combat.fog_meter', { count: c.fogCounter, max: c.fogCounterMax }))}</span>
      </div>
      <div class="combat-log">${logHtml}</div>
      <div class="combat-dashboard">
        <div class="combat-player-bars">
          <div class="combat-player-bar">
            <span class="combat-bar-label">${escapeHtml(reg.t('stat.hp.short'))}</span>
            <div class="combat-bar-track"><span class="combat-bar-fill is-hp" style="width:${Math.max(0, Math.min(100, hp))}%"></span></div>
            <span class="combat-bar-num">${hp}/100</span>
          </div>
          <div class="combat-player-bar">
            <span class="combat-bar-label">${escapeHtml(reg.t('stat.aether.short'))}</span>
            <div class="combat-bar-track"><span class="combat-bar-fill is-aether" style="width:${Math.max(0, Math.min(100, aether))}%"></span></div>
            <span class="combat-bar-num">${aether}/100</span>
          </div>
          ${coatBroken ? `<span class="combat-coat-broken">${escapeHtml(reg.t('explore.combat.coat_broken_tag'))}</span>` : ''}
        </div>
        ${noahCompanion ? `<div class="combat-noah-row">${noahStatus}</div>` : ''}
        <div class="combat-cards">
          <button type="button" class="combat-card is-attack" data-combat-action="attack">
            <span class="combat-card-title">${escapeHtml(reg.t('explore.combat.attack'))}</span>
            <span class="combat-card-effect">${escapeHtml(reg.t('explore.combat.attack_effect', { min: 8, max: 11 }))}</span>
            <span class="combat-card-tag${knockback ? ' is-knockback' : ''}">${knockback ? escapeHtml(reg.t('explore.combat.attack_knockback')) : escapeHtml(reg.t('explore.combat.attack_cost'))}</span>
          </button>
          <button type="button" class="combat-card is-spell" data-combat-action="spell" ${!hasBolt || aether < spell.manaCost ? 'disabled' : ''}>
            <span class="combat-card-title">${escapeHtml(reg.t('explore.combat.spell'))}</span>
            <span class="combat-card-effect">${escapeHtml(reg.t('explore.combat.spell_effect', { min: spell.minDamage, max: spell.maxDamage }))}</span>
            <span class="combat-card-tag${spellCanInterrupt ? ' is-interrupt' : ''}${spellRisky ? ' is-risky' : ''}">${spellRisky ? escapeHtml(reg.t('explore.combat.spell_risky')) : spellCanInterrupt ? escapeHtml(reg.t('explore.combat.spell_interrupt')) : escapeHtml(reg.t('explore.combat.spell_cost_line', { cost: spell.manaCost }))}</span>
          </button>
          <button type="button" class="combat-card is-defend" data-combat-action="defend">
            <span class="combat-card-title">${escapeHtml(reg.t('explore.combat.defend'))}</span>
            <span class="combat-card-effect">${escapeHtml(reg.t('explore.combat.defend_effect'))}</span>
            <span class="combat-card-tag${c.intent?.kind === 'attack' ? ' is-parry' : ''}">${c.intent?.kind === 'attack' ? escapeHtml(reg.t('explore.combat.defend_parry')) : ''}</span>
          </button>
        </div>
        <div class="combat-aux">
          <button type="button" class="combat-aux-btn" data-open-sub="item">${escapeHtml(reg.t('explore.combat.aux_item'))}</button>
          <button type="button" class="combat-aux-btn${c.staggered ? ' is-safe' : ''}" data-combat-action="retreat">${escapeHtml(c.staggered ? reg.t('explore.combat.retreat_safe') : reg.t('explore.combat.retreat_normal'))}</button>
          ${noahCompanion ? `<button type="button" class="combat-aux-btn is-noah" data-open-support="1" ${supportReady ? '' : 'disabled'}>${escapeHtml(reg.t('explore.combat.noah_support'))}</button>` : ''}
          ${coverVisible ? `<button type="button" class="combat-aux-btn is-cover" data-combat-cover="1">${escapeHtml(reg.t('explore.combat.noah_cover'))}</button>` : ''}
        </div>
        ${supportReady ? `<div class="combat-sublist" data-submenu="support">
          <button type="button" class="combat-sub-btn" data-support="mana"><span>${escapeHtml(reg.t('explore.combat.noah_mana'))}</span><span class="combat-sub-meta">${escapeHtml(reg.t('explore.combat.noah_mana_hint'))}</span></button>
          <button type="button" class="combat-sub-btn" data-support="distract"><span>${escapeHtml(reg.t('explore.combat.noah_distract'))}</span><span class="combat-sub-meta">${escapeHtml(reg.t('explore.combat.noah_distract_hint'))}</span></button>
        </div>` : ''}
        ${subHtml}
      </div>
    `;

    this.root.querySelector('[data-open-sub="item"]')?.addEventListener('click', () => {
      this.subMenu = this.subMenu === 'item' ? 'none' : 'item';
      this.render();
    });
    this.root.querySelector('[data-open-support="1"]')?.addEventListener('click', () => {
      this.render();
    });
    this.root.querySelector('[data-combat-action="attack"]')?.addEventListener('click', () => {
      this.engine.dispatch({ type: 'COMBAT_ACTION', action: 'attack' });
      this.render();
    });
    this.root.querySelector('[data-combat-action="spell"]')?.addEventListener('click', () => {
      this.engine.dispatch({ type: 'COMBAT_ACTION', action: 'spell', spellId });
      this.render();
    });
    this.root.querySelector('[data-combat-action="defend"]')?.addEventListener('click', () => {
      this.engine.dispatch({ type: 'COMBAT_ACTION', action: 'defend' });
      this.render();
    });
    this.root.querySelector('[data-combat-action="retreat"]')?.addEventListener('click', () => {
      this.subMenu = 'none';
      this.engine.dispatch({ type: 'COMBAT_ACTION', action: 'retreat' });
      this.render();
    });
    this.root.querySelectorAll('[data-use-item]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const itemId = (btn as HTMLElement).dataset.useItem!;
        this.subMenu = 'none';
        this.engine.dispatch({ type: 'COMBAT_ACTION', action: 'item', itemId });
        this.render();
      });
    });
    this.root.querySelectorAll('[data-support]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kind = (btn as HTMLElement).dataset.support as 'mana' | 'distract';
        this.engine.dispatch({ type: 'COMBAT_SUPPORT', kind });
        this.render();
      });
    });
    this.root.querySelector('[data-combat-cover="1"]')?.addEventListener('click', () => {
      this.engine.dispatch({ type: 'COMBAT_COVER' });
      this.render();
    });
  }
}
