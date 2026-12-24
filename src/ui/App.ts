import type { GameEngine } from '../core/GameEngine';
import type { SettingsManager } from '../core/SettingsManager';
import type { SoundPlayer } from '../core/SettingsManager';
import type { BadgeView, ToneColor } from '../core/types';
import { deriveEffectBadges } from '../core/effectBadges';
import { evaluateCondition } from '../core/ConditionEvaluator';
import { LogRenderer } from './LogRenderer';
import { escapeHtml, formatTime, openSavesModal, openSettingsModal } from './Modals';
import type { ModalHost } from './Modals';
import { APP_VERSION } from '../core/version';
import { TitleAtmosphere, runTitleTransition } from './TitleAtmosphere';
import { MobileHud } from './MobileHud';
import { PACK_SLOTS } from './packConfig';
import { iconMarkup } from './components/Icon';

type Screen = 'title' | 'game';

interface StatRowRefs {
  root: HTMLElement;
  valText: HTMLElement;
  mainFill: HTMLElement;
  ghostFill: HTMLElement;
  value: number;
  ghostTimer: ReturnType<typeof setTimeout> | null;
}

const EASE_IMPACT = 'cubic-bezier(0.16, 1, 0.3, 1)';

/**
 * 主 UI 控制器（纯表现层）：
 * - 标题页保留留白构图；游戏内采用高密度 100vh 锁屏三栏战术布局
 * - 只通过 engine.dispatch(Command) 驱动状态；只订阅 Store / EventBus 渲染
 */
export class App implements ModalHost {
  private screen: Screen = 'title';
  private modalOverlay: HTMLElement | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private logRenderer: LogRenderer | null = null;
  private logHost: HTMLElement | null = null;
  private choiceHost: HTMLElement | null = null;
  private atmosphere = new TitleAtmosphere();
  private titleTransitioning = false;
  private currentViews: ReturnType<GameEngine['choiceViews']> = [];
  private statRefs = new Map<string, StatRowRefs>();
  private choiceRevealTimer: ReturnType<typeof setTimeout> | null = null;
  private choicesDirty = true;
  private lastRenderedChoiceNode = '';
  private lastChoiceSig = '';
  private packTooltip: HTMLElement | null = null;
  private saveFeedbackTimer: ReturnType<typeof setTimeout> | null = null;
  private mobileHud: MobileHud;

  constructor(
    private readonly root: HTMLElement,
    private readonly engine: GameEngine,
    private readonly settings: SettingsManager,
    private readonly sound: SoundPlayer,
  ) {
    this.mobileHud = new MobileHud(engine, settings, this, () => this.renderTitle());
  }

  mount(): void {
    this.applySettings();
    this.settings.subscribe(() => this.applySettings());

    this.engine.store.subscribe(() => {
      if (this.screen === 'game') this.refreshGameView();
    });

    this.engine.bus.on('NODE_ENTERED', () => {
      this.choicesDirty = true;
    });

    this.engine.bus.on('TEXT_RENDER_REQUEST', ({ entry }) => {
      if (this.screen === 'game' && this.logRenderer) {
        this.holdChoicesUntilTextSettled();
        this.logRenderer.push(entry);
      }
    });

    this.engine.bus.on('LOAD_COMPLETED', () => {
      const state = this.engine.store.getState();
      if (this.screen !== 'game') {
        this.screen = 'game';
        this.renderGameShell(false);
      }
      this.choicesDirty = true;
      if (this.logRenderer) this.logRenderer.reset(state.log.slice(-6), true);
      this.refreshGameView(true);
    });

    this.engine.bus.on('CHOICE_SELECTED', ({ risk }) => {
      this.choicesDirty = true;
      this.sound.play(risk === 'danger' ? 'ui.danger' : 'ui.click');
    });

    this.engine.bus.on('FEEDBACK_SHAKE', () => {
      if (this.motionEnabled()) {
        this.playShakeTriple();
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          try { navigator.vibrate(25); } catch { /* ignore */ }
        }
      }
    });
    this.engine.bus.on('FEEDBACK_FLASH', ({ tone }) => {
      if (this.motionEnabled()) this.playStageFlash(tone);
    });
    this.engine.bus.on('FEEDBACK_POP', () => {
      this.sound.play('ui.relic');
      this.pulseRelicBanner();
    });

    window.addEventListener('keydown', (e) => this.handleKeydown(e));
    this.renderTitle();
  }

  private applySettings(): void {
    const s = this.settings.get();
    const html = document.documentElement;
    html.dataset.theme = s.theme;
    html.dataset.fontSize = s.fontSize;
    html.dataset.motion = s.motion ? 'on' : 'off';
    const allowMotion = this.motionEnabled();
    this.logRenderer?.configure({ speed: s.textSpeed, motion: allowMotion });
    this.atmosphere.refreshMotionState();
  }

  private motionEnabled(): boolean {
    const sysReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    return this.settings.get().motion && !sysReduced;
  }

  /* ================= 主页面 ================= */
  private renderTitle(): void {
    this.titleTransitioning = false;
    this.screen = 'title';
    this.logRenderer = null;
    this.statRefs.clear();
    this.packTooltip = null;
    this.clearSaveFeedback();
    this.mobileHud.reset();
    const reg = this.engine.reg;
    const hasSave = this.engine.saves.latestSlot() !== null;

    this.root.innerHTML = '';
    const wrap = document.createElement('div');
    wrap.className = 'title-page';
    wrap.innerHTML = `
      <header class="title-masthead">
        <span class="title-masthead-code">${escapeHtml(reg.t('game.subtitle'))}</span>
        <span class="title-masthead-ver">v${escapeHtml(APP_VERSION.split('-')[0])}</span>
      </header>
      <section class="title-plate">
        <div class="title-mask clip-reveal">
          <h1 class="title-heading">${escapeHtml(reg.t('game.title'))}</h1>
        </div>
      </section>
      <section class="title-band">
        <nav class="title-index" id="title-menu" aria-label="${escapeHtml(reg.t('game.title'))}"></nav>
      </section>
    `;
    const menu = wrap.querySelector<HTMLElement>('#title-menu')!;

    const makeItem = (
      label: string,
      onClick: () => void,
      opts?: { primary?: boolean; id?: string; withTransition?: boolean },
    ) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sweep-btn title-row' + (opts?.primary ? ' is-lead' : '');
      if (opts?.id) b.id = opts.id;
      b.innerHTML = `<span class="sweep-label">${escapeHtml(label)}</span>`;
      b.addEventListener('click', () => {
        if (opts?.withTransition) this.leaveTitleWithTransition(onClick);
        else onClick();
      });
      menu.appendChild(b);
      return b;
    };

    makeItem(reg.t('ui.menu.new_game'), () => this.dispatchNewGame(), {
      primary: true, id: 'btn-new-game', withTransition: true,
    });

    if (hasSave) {
      makeItem(reg.t('ui.menu.continue'), () => this.dispatchContinueGame(), {
        id: 'btn-continue', withTransition: true,
      });
    }

    makeItem(reg.t('ui.menu.saves'), () => {
      openSavesModal(this, this.engine, this.engine.saves, reg, false);
    }, { id: 'btn-open-saves', withTransition: false });

    makeItem(reg.t('ui.menu.settings'), () => {
      openSettingsModal(this, this.settings, reg);
    }, { id: 'btn-open-settings', withTransition: false });

    menu.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const items = Array.from(menu.querySelectorAll<HTMLButtonElement>('.title-row'));
      const idx = items.indexOf(document.activeElement as HTMLButtonElement);
      if (idx < 0) return;
      e.preventDefault();
      const next = (idx + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[next].focus();
    });

    wrap.querySelector<HTMLElement>('.title-heading')?.style.setProperty('--clip-delay', '0ms');
    Array.from(menu.querySelectorAll<HTMLElement>('.title-row')).forEach((el, i) => {
      el.style.setProperty('--clip-delay', `${60 + i * 60}ms`);
    });

    this.root.appendChild(wrap);
    this.atmosphere.setMode('title');
    this.atmosphere.ensureStarted();
    requestAnimationFrame(() => wrap.classList.add('is-entered'));
  }

  private dispatchNewGame(): void {
    this.engine.dispatch({ type: 'NEW_GAME' });
    this.screen = 'game';
    this.renderGameShell(true);
  }

  private dispatchContinueGame(): void {
    const ok = this.engine.dispatch({ type: 'CONTINUE_GAME' }) as boolean;
    if (ok) {
      this.screen = 'game';
      this.renderGameShell(true);
    }
  }

  private leaveTitleWithTransition(action: () => void): void {
    if (this.titleTransitioning) return;
    this.titleTransitioning = true;
    runTitleTransition(this.settings.get().motion, () => {
      action();
      this.titleTransitioning = false;
    });
  }

  /* ================= 游戏内：三栏 100vh 锁屏 ================= */
  private renderGameShell(replayRecent = false): void {
    this.clearChoiceRevealTimer();
    this.clearSaveFeedback();
    this.statRefs.clear();
    this.choicesDirty = true;
    this.lastRenderedChoiceNode = '';
    this.lastChoiceSig = '';
    const reg = this.engine.reg;
    this.root.innerHTML = '';
    const shell = document.createElement('div');
    shell.className = 'game-page';
    shell.id = 'game-shell';

    shell.innerHTML = `
      <header class="game-topbar">
        <div class="topbar-left">
          <span class="top-time" id="top-time"></span>
          <div class="top-env" id="top-env"></div>
        </div>
        <div class="m-menu-wrap">
          <button type="button" class="top-link m-menu-trigger" id="btn-m-menu" aria-label="${escapeHtml(reg.t('ui.hud.act_menu'))}" aria-expanded="false" aria-controls="m-menu-pop">${iconMarkup({ name: 'list', size: 14 })}<span class="top-link-text">${escapeHtml(reg.t('ui.hud.act_menu'))}</span></button>
          <div class="m-menu-pop" id="m-menu-pop" hidden>
            <button type="button" class="m-menu-item" data-m-act="save">${escapeHtml(reg.t('ui.hud.act_save'))}</button>
            <button type="button" class="m-menu-item" data-m-act="saves">${escapeHtml(reg.t('ui.hud.act_saves'))}</button>
            <button type="button" class="m-menu-item" data-m-act="settings">${escapeHtml(reg.t('ui.hud.act_settings'))}</button>
            <button type="button" class="m-menu-item" data-m-act="title">${escapeHtml(reg.t('ui.hud.act_title'))}</button>
          </div>
        </div>
        <nav class="top-links desktop-top-links">
          <button type="button" class="top-link" id="btn-top-save">${iconMarkup({ name: 'floppy-disk', size: 14 })}<span class="top-link-text">${escapeHtml(reg.t('ui.hud.act_save'))}</span></button>
          <button type="button" class="top-link" id="btn-top-saves">${iconMarkup({ name: 'archive', size: 14 })}<span class="top-link-text">${escapeHtml(reg.t('ui.hud.act_saves'))}</span></button>
          <button type="button" class="top-link" id="btn-top-settings">${iconMarkup({ name: 'gear-six', size: 14 })}<span class="top-link-text">${escapeHtml(reg.t('ui.hud.act_settings'))}</span></button>
          <button type="button" class="top-link" id="btn-top-title">${iconMarkup({ name: 'house', size: 14 })}<span class="top-link-text">${escapeHtml(reg.t('ui.hud.act_title'))}</span></button>
        </nav>
      </header>

      <section class="m-strip-wrap">
        <div class="m-stat-strip" id="m-stat-strip"></div>
        <div class="m-info-bar" id="m-info-bar" hidden></div>
      </section>

      <div class="game-columns">
        <aside class="hud-col left-col" id="left-rail">
          <section class="col-section">
            <div class="stat-list" id="stat-list"></div>
          </section>
          <section class="col-section" id="traits-section" hidden>
            <h2 class="col-caption">状态</h2>
            <div class="trait-chips" id="trait-chips"></div>
          </section>
          <section class="col-section pack-section">
            <div class="pack-head">
              <h2 class="col-caption">${escapeHtml(reg.t('ui.hud.panel_pack'))}</h2>
              <span class="pack-capacity" id="pack-capacity"></span>
            </div>
            <div class="pack-grid" id="pack-list"></div>
          </section>
        </aside>

        <main class="hud-center" id="reading-area">
          <div class="center-inner">
            <h1 class="scene-title" id="scene-title"></h1>
            <div class="log-stream" id="log-box"></div>
            <section class="action-dock" id="decision-zone">
              <div class="choice-stream" id="choice-list"></div>
            </section>
          </div>
          <section class="m-panel" id="m-panel-pack" hidden></section>
          <section class="m-panel" id="m-panel-area" hidden></section>
        </main>

        <aside class="hud-col right-col" id="right-rail">
          <section class="col-section">
            <h2 class="col-caption">${escapeHtml(reg.t('ui.hud.panel_world'))}</h2>
            <div class="intel-cards" id="world-intel"></div>
          </section>
          <section class="col-section">
            <h2 class="col-caption">${escapeHtml(reg.t('ui.hud.panel_objectives'))}</h2>
            <ul class="objective-list" id="world-objectives"></ul>
          </section>
          <section class="col-section exits-section">
            <h2 class="col-caption">${escapeHtml(reg.t('ui.hud.panel_exits'))}</h2>
            <div class="exit-list" id="world-exits"></div>
          </section>
        </aside>
      </div>

      <nav class="m-tabbar" aria-label="底部面板">
        <button type="button" class="m-tab-btn" data-m-view="action">
          <span class="m-tab-label">${escapeHtml(reg.t('ui.hud.tab_action'))}</span>
        </button>
        <button type="button" class="m-tab-btn" data-m-view="pack">
          <span class="m-tab-label">${escapeHtml(reg.t('ui.hud.panel_pack'))}</span>
          <span class="m-tab-meta" id="m-tab-pack">0/${PACK_SLOTS}</span>
        </button>
        <button type="button" class="m-tab-btn" data-m-view="area">
          <span class="m-tab-label">${escapeHtml(reg.t('ui.hud.tab_area'))}</span>
          <span class="m-tab-meta m-tab-status" id="m-tab-safety">—</span>
        </button>
      </nav>
      <div class="pack-tooltip" id="pack-tooltip" role="tooltip" hidden></div>
    `;
    this.root.appendChild(shell);
    this.packTooltip = shell.querySelector<HTMLElement>('#pack-tooltip');
    this.atmosphere.setMode('game');
    this.atmosphere.ensureStarted();

    this.mobileHud.reset();
    this.mobileHud.bind(shell);

    this.logHost = shell.querySelector('#log-box');
    this.choiceHost = shell.querySelector('#choice-list');
    this.logRenderer = new LogRenderer(this.logHost!, {
      onSettled: () => {
        this.releaseChoicesWithStagger();
        this.scrollMobileReadingToBottom(true);
      },
      onScroll: () => this.scrollMobileReadingToBottom(false),
    });
    this.logRenderer.configure({ speed: this.settings.get().textSpeed, motion: this.motionEnabled() });

    const saveBtn = shell.querySelector<HTMLButtonElement>('#btn-top-save')!;
    saveBtn.addEventListener('click', () => {
      this.engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });
      this.notify(reg.t('ui.saves.saved_ok', { slot: reg.t('ui.saves.manual_slot', { n: 1 }) }));
      this.flashSaveButton(saveBtn, reg.t('ui.hud.act_save'), reg.t('ui.hud.act_saved'));
    });
    shell.querySelector('#btn-top-saves')!.addEventListener('click', () => {
      openSavesModal(this, this.engine, this.engine.saves, reg, true);
    });
    shell.querySelector('#btn-top-settings')!.addEventListener('click', () => {
      openSettingsModal(this, this.settings, reg);
    });
    shell.querySelector('#btn-top-title')!.addEventListener('click', () => {
      runTitleTransition(this.settings.get().motion, () => this.renderTitle());
    });

    if (replayRecent && this.engine.store.getState().log.length > 0) {
      this.logRenderer.reset(this.engine.store.getState().log.slice(-6), true);
    } else {
      this.logRenderer.reset(this.engine.store.getState().log, false);
    }
    this.refreshGameView(true);
    requestAnimationFrame(() => this.scrollMobileReadingToBottom(false));
  }

  private flashSaveButton(btn: HTMLButtonElement, originalText: string, savedText: string): void {
    if (this.saveFeedbackTimer) clearTimeout(this.saveFeedbackTimer);
    const render = (icon: string, text: string) => {
      btn.innerHTML = `${iconMarkup({ name: icon, size: 14 })}<span class="top-link-text">${escapeHtml(text)}</span>`;
    };
    render('check', savedText);
    btn.classList.add('is-saved');
    this.saveFeedbackTimer = setTimeout(() => {
      this.saveFeedbackTimer = null;
      if (!btn.isConnected) return;
      render('floppy-disk', originalText);
      btn.classList.remove('is-saved');
    }, 1200);
  }

  private clearSaveFeedback(): void {
    if (this.saveFeedbackTimer) {
      clearTimeout(this.saveFeedbackTimer);
      this.saveFeedbackTimer = null;
    }
  }

  private scrollMobileReadingToBottom(smooth: boolean): void {
    if (this.screen !== 'game') return;
    if (!window.matchMedia?.('(max-width: 767px)').matches) return;
    const el = document.querySelector<HTMLElement>('.center-inner');
    if (!el || el.hidden) return;
    const top = el.scrollHeight;
    if (smooth && this.motionEnabled()) el.scrollTo({ top, behavior: 'smooth' });
    else el.scrollTop = top;
  }

  private refreshGameView(initial = false): void {
    if (this.screen !== 'game' || !this.logHost) return;
    const reg = this.engine.reg;
    const state = this.engine.store.getState();
    const node = this.engine.currentNode();
    const world = node.world;

    const topTime = document.getElementById('top-time');
    if (topTime) {
      topTime.innerHTML = `${iconMarkup({ name: 'clock', size: 13, className: 'env-icon' })}<span>${escapeHtml(reg.t('ui.hud.time', formatTime(state.time)))}</span>`;
    }

    const topEnv = document.getElementById('top-env');
    if (topEnv) {
      const envSig = JSON.stringify(world?.env ?? []);
      if (topEnv.dataset.sig !== envSig) {
        topEnv.dataset.sig = envSig;
        topEnv.innerHTML = (world?.env ?? [])
          .map((t) => {
            const icon = t.icon ? iconMarkup({ name: t.icon, size: 13, className: 'env-icon' }) : '';
            if (t.keyKey && t.valueKey) {
              return `<span class="env-kv">${icon}<span class="env-key">${escapeHtml(reg.t(t.keyKey))}</span><span class="env-val tone-${t.tone ?? 'neutral'}">${escapeHtml(reg.t(t.valueKey))}</span></span>`;
            }
            let txt = reg.t(t.labelKey);
            if (txt.startsWith('灰雾浓度：')) txt = '灰雾 ' + txt.slice(5);
            return `<span class="env-tag tone-${t.tone ?? 'neutral'}">${icon}${escapeHtml(txt)}</span>`;
          })
          .join('');
      }
    }

    const st = document.getElementById('scene-title');
    if (st) st.textContent = world ? reg.t(world.locationKey) : reg.t(node.titleKey);

    this.renderCompactStats(state.stats, initial || this.statRefs.size === 0);
    this.renderTraits(state.tags);
    this.renderPack(state.inventory);
    this.renderWorldSide();
    this.mobileHud.refresh(state, initial);

    const nextViews = this.engine.choiceViews(node);
    const sig = nextViews.map((v) => `${v.choice.id}:${v.enabled ? 1 : 0}`).join('|');
    if (this.choicesDirty || this.lastRenderedChoiceNode !== node.id || this.lastChoiceSig !== sig) {
      this.choicesDirty = false;
      this.lastRenderedChoiceNode = node.id;
      this.lastChoiceSig = sig;
      this.currentViews = nextViews;
      const typingNow = this.logRenderer?.isTyping() ?? false;
      if (typingNow && this.motionEnabled()) {
        this.choiceHost?.setAttribute('data-waiting', '1');
        this.choiceHost?.classList.remove('is-revealed');
        this.choiceHost?.classList.add('is-held');
      }
      this.renderChoices(typingNow);
    }
  }

  /* ---------- 左栏：2×2 紧凑属性指标网格（3px 残影条） ---------- */
  private renderCompactStats(stats: Record<string, number>, initial: boolean): void {
    const reg = this.engine.reg;
    const list = document.getElementById('stat-list');
    if (!list) return;

    if (this.statRefs.size === 0) {
      for (const def of reg.orderedStats()) {
        const val = stats[def.id] ?? def.initial;
        const row = document.createElement('div');
        row.className = 'stat-item';
        row.dataset.statId = def.id;
        row.innerHTML = `
          <div class="stat-main-row">${iconMarkup({ name: def.icon ?? 'circle', size: 13, className: `stat-icon tone-${def.tone}` })}<span class="stat-text-col"><span class="stat-name">${escapeHtml(reg.t(def.nameKey))}</span><span class="stat-val"><span class="stat-num-text" data-val="${val}">${val}</span><span class="stat-max">/${def.max}</span></span></span></div>
          <div class="stat-bar">
            <div class="stat-ghost" data-tone="${def.tone}"></div>
            <div class="stat-main" data-tone="${def.tone}"></div>
          </div>
          <div class="stat-float-slot"></div>
          <div class="stat-tooltip" role="tooltip">${escapeHtml(reg.t(def.descKey))}</div>
        `;
        const mainFill = row.querySelector('.stat-main') as HTMLElement;
        const ghostFill = row.querySelector('.stat-ghost') as HTMLElement;
        const valText = row.querySelector('.stat-num-text') as HTMLElement;
        const pct = ((val - def.min) / (def.max - def.min || 1)) * 100;
        mainFill.style.width = `${pct}%`;
        ghostFill.style.width = `${pct}%`;
        row.addEventListener('pointerenter', () => row.classList.add('show-tip'));
        row.addEventListener('pointerleave', () => row.classList.remove('show-tip'));

        this.statRefs.set(def.id, { root: row, valText, mainFill, ghostFill, value: val, ghostTimer: null });
        list.appendChild(row);
      }
      return;
    }

    for (const def of reg.orderedStats()) {
      const refs = this.statRefs.get(def.id);
      if (!refs) continue;
      const next = stats[def.id] ?? def.initial;
      const prev = refs.value;
      if (next === prev) continue;
      refs.value = next;

      const pct = Math.max(0, Math.min(100, ((next - def.min) / (def.max - def.min || 1)) * 100));
      const prevPct = Math.max(0, Math.min(100, ((prev - def.min) / (def.max - def.min || 1)) * 100));
      const delta = next - prev;
      const isHarm = (def.id === 'corruption' && delta > 0) || (def.polarity === 'positive' && delta < 0);

      if (!this.motionEnabled() || initial) {
        refs.mainFill.style.transition = 'none';
        refs.ghostFill.style.transition = 'none';
        refs.mainFill.style.width = `${pct}%`;
        refs.ghostFill.style.width = `${pct}%`;
        refs.valText.textContent = String(next);
        refs.valText.dataset.val = String(next);
        continue;
      }

      refs.mainFill.style.transition = 'none';
      refs.mainFill.style.width = `${pct}%`;
      if (refs.ghostTimer) clearTimeout(refs.ghostTimer);
      refs.ghostFill.style.transition = 'none';
      refs.ghostFill.style.width = `${prevPct}%`;
      void refs.ghostFill.offsetWidth;
      refs.ghostTimer = setTimeout(() => {
        refs.ghostFill.style.transition = `width 380ms ${EASE_IMPACT}`;
        refs.ghostFill.style.width = `${pct}%`;
      }, 180);

      this.animateNumber(refs.valText, prev, next);
      this.spawnDeltaFloat(refs.root, delta, def.tone, isHarm);
    }
  }

  private animateNumber(el: HTMLElement, from: number, to: number): void {
    el.dataset.val = String(to);
    const duration = 240;
    const start = performance.now();
    const frame = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 4;
      el.textContent = String(Math.round(from + (to - from) * eased));
      if (t < 1 && el.isConnected) requestAnimationFrame(frame);
      else el.textContent = String(to);
    };
    requestAnimationFrame(frame);
  }

  private spawnDeltaFloat(row: HTMLElement, delta: number, tone: ToneColor, isHarm: boolean): void {
    const slot = row.querySelector('.stat-float-slot') as HTMLElement;
    const el = document.createElement('span');
    const toneColor = isHarm ? 'cinnabar' : tone === 'safe' ? 'cinnabar-safe' : tone === 'arcane' ? 'indigo' : 'ink';
    el.className = `delta-pop tone-${toneColor}`;
    el.textContent = delta > 0 ? `+${delta}` : String(delta);
    slot.appendChild(el);
    const anim = el.animate(
      [
        { transform: 'translate3d(0, 4px, 0)', opacity: 0 },
        { transform: 'translate3d(0, -3px, 0)', opacity: 1, offset: 0.2 },
        { transform: 'translate3d(0, -18px, 0)', opacity: 0 },
      ],
      { duration: 540, easing: EASE_IMPACT },
    );
    anim.onfinish = () => el.remove();
  }

  /* ---------- 左栏：状态 Chips ---------- */
  private renderTraits(tags: string[]): void {
    const reg = this.engine.reg;
    const section = document.getElementById('traits-section');
    const host = document.getElementById('trait-chips');
    if (section) section.hidden = tags.length === 0;
    if (!host) return;
    if (tags.length === 0) {
      host.innerHTML = '';
      host.dataset.sig = '';
      return;
    }
    const sig = tags.join(',');
    if (host.dataset.sig === sig) return;
    host.dataset.sig = sig;
    host.innerHTML = '';
    for (const tagId of tags) {
      const t = reg.tags.tryGet(tagId);
      if (!t) continue;
      const chip = document.createElement('span');
      chip.className = 'trait-chip';
      chip.dataset.tone = t.tone;
      chip.dataset.tagId = tagId;
      chip.textContent = reg.t(t.nameKey);
      chip.title = reg.t(t.descKey);
      host.appendChild(chip);
    }
  }

  /* ---------- 左栏：8 格生存背包（分类色条 + 纯色 Tooltip + 点击使用） ---------- */
  private renderPack(inventory: Record<string, number>): void {
    const reg = this.engine.reg;
    const host = document.getElementById('pack-list');
    const cap = document.getElementById('pack-capacity');
    if (!host) return;
    const entries = Object.entries(inventory).filter(([, n]) => n > 0).sort(([a], [b]) => a.localeCompare(b));
    const sig = JSON.stringify(entries);
    if (host.dataset.sig === sig) return;
    host.dataset.sig = sig;
    this.hidePackTooltip();
    host.innerHTML = '';
    if (cap) cap.textContent = reg.t('ui.hud.pack_slots', { used: entries.length, total: PACK_SLOTS });

    for (const [itemId, count] of entries) {
      const item = reg.items.tryGet(itemId);
      const usable = !!item?.useEffects && item.useEffects.length > 0;
      const name = item ? reg.t(item.nameKey) : itemId;
      const desc = item ? reg.t(item.descKey) : '';
      const kind = item?.kindKey ? reg.t(item.kindKey) : '';
      const weight = item ? reg.t('ui.hud.item_weight', { weight: item.weight }) : '';
      const hint = reg.t(usable ? 'ui.hud.item_use_hint' : 'ui.hud.item_passive_hint');
      const tipHtml = `
        <div class="pack-tip-head">
          <span class="pack-tip-name">${escapeHtml(name)}</span>
          ${kind ? `<span class="pack-tip-kind">${escapeHtml(kind)}</span>` : ''}
        </div>
        <p class="pack-tip-desc">${escapeHtml(desc)}</p>
        <div class="pack-tip-meta"><span>${escapeHtml(weight)}</span><span>${escapeHtml(hint)}</span></div>
      `;

      const slot = document.createElement(usable ? 'button' : 'div') as HTMLElement;
      if (slot instanceof HTMLButtonElement) slot.type = 'button';
      slot.className = 'pack-slot' + (usable ? ' is-usable' : '');
      slot.dataset.itemId = itemId;
      slot.dataset.slotTone = item?.slotTone ?? 'neutral';
      slot.dataset.kind = item?.kindKey ? item.kindKey.split('.').pop() ?? '' : '';
      slot.innerHTML = `
        <span class="pack-slot-head">${iconMarkup({ name: item?.icon ?? 'package', size: 16, className: 'pack-slot-icon' })}<span class="pack-slot-name">${escapeHtml(name)}</span></span>
        <span class="pack-slot-count">×${count}</span>
      `;
      slot.addEventListener('pointerenter', () => this.showPackTooltip(slot, tipHtml));
      slot.addEventListener('pointerleave', () => this.hidePackTooltip());
      slot.addEventListener('focus', () => this.showPackTooltip(slot, tipHtml));
      slot.addEventListener('blur', () => this.hidePackTooltip());
      if (usable) {
        slot.addEventListener('click', () => {
          this.hidePackTooltip();
          this.engine.dispatch({ type: 'USE_ITEM', itemId });
        });
      }
      host.appendChild(slot);
    }

    for (let i = entries.length; i < PACK_SLOTS; i++) {
      const empty = document.createElement('div');
      empty.className = 'pack-slot is-empty';
      empty.setAttribute('aria-hidden', 'true');
      host.appendChild(empty);
    }
  }

  private showPackTooltip(anchor: HTMLElement, html: string): void {
    const tip = this.packTooltip;
    if (!tip) return;
    tip.innerHTML = html;
    tip.hidden = false;
    const rect = anchor.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    const margin = 8;
    let left = rect.right + 12;
    if (left + tipRect.width > window.innerWidth - margin) left = rect.left - tipRect.width - 12;
    left = Math.max(margin, left);
    let top = rect.top;
    if (top + tipRect.height > window.innerHeight - margin) top = window.innerHeight - margin - tipRect.height;
    top = Math.max(margin, top);
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  }

  private hidePackTooltip(): void {
    if (this.packTooltip) this.packTooltip.hidden = true;
  }

  /* ---------- 右栏：区域情报 / 目标 / 周边动向 ---------- */
  private renderWorldSide(): void {
    const reg = this.engine.reg;
    const state = this.engine.store.getState();
    const node = this.engine.currentNode();
    const w = node.world;

    const intelHost = document.getElementById('world-intel');
    if (intelHost) {
      const intelSig = JSON.stringify(w?.intel ?? []);
      if (intelHost.dataset.sig !== intelSig) {
        intelHost.dataset.sig = intelSig;
        intelHost.innerHTML = (w?.intel ?? [])
          .map((t) => {
            const label = t.cardLabelKey ? reg.t(t.cardLabelKey) : t.keyKey ? reg.t(t.keyKey) : reg.t(t.labelKey);
            const value = t.cardValueKey ? reg.t(t.cardValueKey) : t.valueKey ? reg.t(t.valueKey) : '';
            return `<div class="intel-card"><span class="intel-card-label">${escapeHtml(label)}</span><span class="intel-card-val tone-${t.tone ?? 'neutral'}">${escapeHtml(value)}</span></div>`;
          })
          .join('');
      }
    }

    const objHost = document.getElementById('world-objectives');
    if (objHost) {
      const objSig = (w?.objectives ?? []).join('|');
      if (objHost.dataset.sig !== objSig) {
        objHost.dataset.sig = objSig;
        objHost.innerHTML = (w?.objectives ?? []).map((k) => `<li>${escapeHtml(reg.t(k))}</li>`).join('');
      }
    }

    const exitHost = document.getElementById('world-exits');
    if (!exitHost) return;
    const exSig = JSON.stringify([
      node.id,
      state.phase,
      w?.exits.map((ex) => (ex.condition ? evaluateCondition(ex.condition, { state }) : true)),
    ]);
    if (exitHost.dataset.sig === exSig) return;
    exitHost.dataset.sig = exSig;
    exitHost.innerHTML = '';

    for (const ex of w?.exits ?? []) {
      const label = reg.t(ex.labelKey);
      const condOk = ex.condition ? evaluateCondition(ex.condition, { state }) : true;
      // 序章只展示周边名称与封锁状态；进入主世界阶段后接管为可点击移动菜单
      const travelable = state.phase === 'world' && !!ex.targetNodeId && ex.targetNodeId !== node.id && condOk;

      if (travelable && ex.targetNodeId) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'exit-row is-travel';
        btn.dataset.exitTarget = ex.targetNodeId;
        const statusText = ex.statusKey ? reg.t(ex.statusKey) : reg.t('exitStatus.open');
        btn.innerHTML = `<span class="exit-name">${escapeHtml(label)}</span><span class="exit-tag tag-open">${iconMarkup({ name: 'arrow-right', size: 12 })}<span>${escapeHtml(statusText)}</span></span>`;
        btn.addEventListener('click', () => {
          this.engine.dispatch({ type: 'TRAVEL', nodeId: ex.targetNodeId! });
        });
        exitHost.appendChild(btn);
      } else {
        const row = document.createElement('div');
        row.className = 'exit-row is-locked';
        row.setAttribute('aria-disabled', 'true');
        const lockedText = ex.statusKey && ex.statusKey !== 'exitStatus.open' ? reg.t(ex.statusKey) : reg.t('exitStatus.fog_blocked');
        row.innerHTML = `<span class="exit-name">${escapeHtml(label)}</span><span class="exit-tag">${iconMarkup({ name: 'lock', size: 12 })}<span>${escapeHtml(lockedText)}</span></span>`;
        exitHost.appendChild(row);
      }
    }
  }

  /* ---------- 中栏底部：单列全宽选项区（右侧代价标签 10px 间距） ---------- */
  private renderChoices(typingNow = false): void {
    if (!this.choiceHost) return;
    const reg = this.engine.reg;
    this.choiceHost.innerHTML = '';

    this.currentViews.forEach((view, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'choice-row';
      btn.disabled = !view.enabled;
      btn.dataset.choiceId = view.choice.id;
      btn.style.setProperty('--opt-delay', `${idx * 45}ms`);

      const badges: BadgeView[] = [
        ...deriveEffectBadges(view.choice.effects, reg),
        ...(view.choice.badges ?? []),
      ];
      const seen = new Set<string>();
      const allBadges: Array<{ text: string; tone: ToneColor }> = [];
      for (const b of badges) {
        if (seen.has(b.text)) continue;
        seen.add(b.text);
        allBadges.push({ text: b.text, tone: b.tone });
      }
      const compact = allBadges.slice(0, 2);

      const renderBadges = (arr: Array<{ text: string; tone: ToneColor }>) => arr.map((b) => `<span class="choice-meta meta-${b.tone}">${escapeHtml(b.text)}</span>`).join('');
      const desktopTags = renderBadges(compact);
      const mobileTags = renderBadges(allBadges);
      const hasTags = !!view.lockReason || allBadges.length > 0;
      const tagsHtml = view.lockReason
        ? `<span class="choice-meta lock-tag">${escapeHtml(reg.t('ui.hud.locked_prefix'))}${escapeHtml(view.lockReason)}</span>`
        : `<span class="tags-desktop">${desktopTags}</span><span class="tags-mobile">${mobileTags}</span>`;

      btn.innerHTML = `
        <span class="choice-sweep" aria-hidden="true"></span>
        <span class="choice-label">${escapeHtml(reg.t(view.choice.labelKey))}</span>
        ${hasTags ? `<span class="choice-tags">${tagsHtml}</span>` : ''}
      `;
      btn.title = reg.t(view.choice.labelKey);
      btn.addEventListener('click', () => this.performChoice(view.choice.id, btn));
      this.choiceHost!.appendChild(btn);
    });

    if (!typingNow) this.releaseChoicesWithStagger();
  }

  private holdChoicesUntilTextSettled(): void {
    if (!this.choiceHost || !this.motionEnabled()) return;
    this.choiceHost.dataset.waiting = '1';
    this.choiceHost.classList.remove('is-revealed');
    this.choiceHost.classList.add('is-held');
    this.clearChoiceRevealTimer();
    this.choiceRevealTimer = setTimeout(() => {
      if (this.choiceHost?.dataset.waiting === '1') this.logRenderer?.completeAll();
    }, 4500);
  }

  private releaseChoicesWithStagger(): void {
    if (!this.choiceHost) return;
    delete this.choiceHost.dataset.waiting;
    this.clearChoiceRevealTimer();
    this.choiceHost.classList.remove('is-held');
    void this.choiceHost.offsetWidth;
    this.choiceHost.classList.add('is-revealed');
    requestAnimationFrame(() => this.scrollMobileReadingToBottom(true));
  }

  private clearChoiceRevealTimer(): void {
    if (this.choiceRevealTimer) {
      clearTimeout(this.choiceRevealTimer);
      this.choiceRevealTimer = null;
    }
  }

  private performChoice(choiceId: string, sourceBtn?: HTMLElement | null): void {
    if (sourceBtn && this.motionEnabled()) sourceBtn.classList.add('is-committed');
    this.engine.dispatch({ type: 'CHOOSE', choiceId });
  }

  /* ---------- 打击反馈（180ms 微震 3 次 + 150ms 暗锈红闪烁） ---------- */
  private playShakeTriple(): void {
    const target = document.getElementById('reading-area') ?? this.root;
    target.animate(
      [
        { transform: 'translate3d(0, 0, 0)' },
        { transform: 'translate3d(-4px, 0, 0)', offset: 0.17 },
        { transform: 'translate3d(4px, 0, 0)', offset: 0.34 },
        { transform: 'translate3d(-4px, 0, 0)', offset: 0.51 },
        { transform: 'translate3d(4px, 0, 0)', offset: 0.68 },
        { transform: 'translate3d(-2px, 0, 0)', offset: 0.84 },
        { transform: 'translate3d(0, 0, 0)' },
      ],
      { duration: 180, easing: EASE_IMPACT },
    );
  }

  private playStageFlash(tone: ToneColor): void {
    if (!this.motionEnabled()) return;
    const area = document.getElementById('reading-area');
    if (!area) return;
    const colorMap: Record<ToneColor, string> = {
      danger: '#C94A4A',
      warn: '#C87D32',
      safe: '#4E8C69',
      arcane: '#4A8F99',
      neutral: '#7C858E',
    };
    let bar = area.querySelector<HTMLElement>('.edge-flash-bar');
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'edge-flash-bar';
      area.prepend(bar);
    }
    bar.style.backgroundColor = colorMap[tone];
    bar.animate([{ opacity: 1 }, { opacity: 1, offset: 0.45 }, { opacity: 0 }], {
      duration: 150,
      easing: 'linear',
    });

    const flashTargets = document.querySelectorAll(
      tone === 'danger'
        ? '.stat-item[data-stat-id="corruption"] .stat-main, .stat-item[data-stat-id="hp"] .stat-main'
        : '.stat-item .stat-main',
    );
    flashTargets.forEach((targetRow) => {
      targetRow.animate([{ opacity: 1 }, { opacity: 0.2 }, { opacity: 1 }], { duration: 150, easing: 'linear' });
    });
  }

  private pulseRelicBanner(): void {
    if (!this.motionEnabled()) return;
    const zone = document.getElementById('decision-zone');
    zone?.animate([{ transform: 'translateY(4px)' }, { transform: 'translateY(0)' }], {
      duration: 200,
      easing: EASE_IMPACT,
    });
  }

  /* ---------- 快捷键 ---------- */
  private handleKeydown(e: KeyboardEvent): void {
    const target = e.target as HTMLElement | null;
    const typingField = target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT');
    if (typingField) return;

    if (e.key === 'Escape' && this.modalOverlay) {
      e.preventDefault();
      this.closeModal();
      return;
    }
    if (e.key === 'Escape' && this.mobileHud?.isOpen()) {
      e.preventDefault();
      this.mobileHud.close();
      return;
    }
    if (this.modalOverlay || this.screen !== 'game') return;

    if (e.key === ' ' || e.key === 'Enter') {
      const focusedBtn = target && target.tagName === 'BUTTON' ? (target as HTMLButtonElement) : null;
      if (this.logRenderer?.isTyping()) {
        e.preventDefault();
        this.logRenderer.completeAll();
        return;
      }
      if (e.key === ' ' || !focusedBtn) e.preventDefault();
      return;
    }

    const num = Number(e.key);
    if (Number.isInteger(num) && num >= 1 && num <= 9) {
      const view = this.currentViews[num - 1];
      if (view && view.enabled) {
        e.preventDefault();
        this.logRenderer?.completeAll();
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        const btn = this.choiceHost?.querySelector<HTMLElement>(`[data-choice-id="${view.choice.id}"]`);
        this.performChoice(view.choice.id, btn ?? null);
      } else if (view && !view.enabled) {
        this.sound.play('ui.danger');
      }
    }
  }

  /* ---------- 弹窗宿主 ---------- */
  openModal(build: (body: HTMLElement, close: () => void) => void): void {
    this.closeModal();
    const overlay = document.createElement('div');
    overlay.className = 'modal-backdrop';
    const modal = document.createElement('div');
    modal.className = 'modal-sheet';
    modal.setAttribute('role', 'dialog');
    overlay.appendChild(modal);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) this.closeModal();
    });
    document.body.appendChild(overlay);
    this.modalOverlay = overlay;
    if (this.motionEnabled()) {
      modal.animate(
        [{ transform: 'translate3d(0, 16px, 0)', opacity: 0 }, { transform: 'translate3d(0, 0, 0)', opacity: 1 }],
        { duration: 180, easing: EASE_IMPACT },
      );
    }
    build(modal, () => this.closeModal());
  }

  closeModal(): void {
    document.querySelectorAll('.modal-backdrop').forEach((el) => el.remove());
    this.modalOverlay = null;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  notify(text: string, isError = false): void {
    const toast = document.createElement('div');
    toast.className = 'paper-toast' + (isError ? ' is-error' : '');
    toast.textContent = text;
    document.body.appendChild(toast);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => toast.remove(), 2400);
  }
}
