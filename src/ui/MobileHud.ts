import type { GameEngine } from '../core/GameEngine';
import type { SettingsManager } from '../core/SettingsManager';
import type { GameState } from '../core/types';
import type { HudModule } from '../core/defaults';
import { evaluateCondition } from '../core/ConditionEvaluator';
import { escapeHtml, openSavesModal, openSettingsModal } from './Modals';
import type { ModalHost } from './Modals';
import { runTitleTransition } from './TitleAtmosphere';
import { PACK_SLOTS, occupiedPackSlots } from './packConfig';
import { iconMarkup } from './components/Icon';
import { renderNpcRowsHtml } from './npcView';
import { renderInlineRichHtml } from './richInlineHtml';

interface StripStatRefs {
  root: HTMLElement;
  valText: HTMLElement;
  mainFill: HTMLElement;
  ghostFill: HTMLElement;
  value: number;
  ghostTimer: ReturnType<typeof setTimeout> | null;
}

type MobileView = 'action' | 'pack' | 'area';

const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';

/**
 * 移动端竖屏 UI 控制器：
 * - 顶部 4 列属性卡 + 底部 4 格视图切换条固定不动
 * - 中部主视口在 行动 / 背包 / 情报 / 地图 之间原地切换（透明背景，灰雾持续流动）
 * - 右上角 ≡ 触发紧贴按钮的紧凑下拉系统菜单
 */
export class MobileHud {
  private activeView: MobileView = 'action';
  private menuOpen = false;
  private docClickHandler: ((e: MouseEvent) => void) | null = null;
  private infoText = '';
  private statRefs = new Map<string, StripStatRefs>();
  private hudInitialized = false;
  private lastUnlockedHud: Partial<Record<HudModule, boolean>> = {};
  private seenAreaModules = new Set<HudModule>(['objective', 'npc', 'map', 'environment']);
  private seenPackModules = new Set<HudModule>();
  private glowTimers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    private readonly engine: GameEngine,
    private readonly settings: SettingsManager,
    private readonly modalHost: ModalHost,
    private readonly onReturnTitle: () => void,
  ) {}

  reset(): void {
    this.removeDocClick();
    this.activeView = 'action';
    this.menuOpen = false;
    this.infoText = '';
    this.statRefs.clear();
    this.hudInitialized = false;
    this.lastUnlockedHud = {};
    this.seenAreaModules = new Set<HudModule>();
    this.seenPackModules = new Set<HudModule>();
    for (const t of this.glowTimers.values()) clearTimeout(t);
    this.glowTimers.clear();
  }

  bind(shell: HTMLElement): void {
    const menuBtn = shell.querySelector<HTMLElement>('#btn-m-menu');
    menuBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleMenu();
    });

    shell.querySelector('[data-m-act="codex"]')?.addEventListener('click', () => {
      this.closeMenu();
      this.modalHost.openCodex?.();
    });
    shell.querySelector('[data-m-act="save"]')?.addEventListener('click', () => {
      const reg = this.engine.reg;
      this.engine.dispatch({ type: 'SAVE_SLOT', slotId: 'manual_1' });
      this.modalHost.notify(reg.t('ui.saves.saved_ok', { slot: reg.t('ui.saves.manual_slot', { n: 1 }) }));
      this.closeMenu();
    });
    shell.querySelector('[data-m-act="saves"]')?.addEventListener('click', () => {
      this.closeMenu();
      openSavesModal(this.modalHost, this.engine, this.engine.saves, this.engine.reg, true);
    });
    shell.querySelector('[data-m-act="settings"]')?.addEventListener('click', () => {
      this.closeMenu();
      openSettingsModal(this.modalHost, this.settings, this.engine.reg);
    });
    shell.querySelector('[data-m-act="title"]')?.addEventListener('click', () => {
      this.closeMenu();
      runTitleTransition(this.settings.get().motion, this.onReturnTitle);
    });

    shell.querySelectorAll<HTMLElement>('.m-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const view = btn.dataset.mView as MobileView;
        this.closeMenu();
        if (this.activeView === view) {
          if (view !== 'action') this.setView('action');
          return;
        }
        this.setView(view);
      });
    });

    shell.querySelector('#m-info-bar')?.addEventListener('click', () => this.hideInfo());
    shell.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (this.infoText && !t.closest('#m-stat-strip') && !t.closest('#m-info-bar')) {
        this.hideInfo();
      }
    });

    this.removeDocClick();
    this.docClickHandler = (e: MouseEvent) => {
      if (!this.menuOpen) return;
      const target = e.target as Element | null;
      if (target?.closest?.('#m-menu-pop, #btn-m-menu')) return;
      this.closeMenu();
    };
    document.addEventListener('click', this.docClickHandler);

    this.syncViews(false);
    this.syncMenu();
  }

  close(): void {
    this.closeMenu();
    if (this.activeView !== 'action') this.setView('action', false);
  }

  isOpen(): boolean {
    return this.menuOpen || this.activeView !== 'action';
  }

  refresh(state: GameState, initial = false): void {
    this.renderStrip(state.stats, initial, state.unlockedHud.vitals);
    this.renderSurvivalStrip(state.stats, state.unlockedHud.survival);
    this.renderTabbar(state);
    this.syncMobileChrome(state, initial);
    if (this.activeView !== 'action') this.renderPanel(this.activeView, state);
  }

  private clearTabGlow(view: MobileView): void {
    const btn = document.querySelector<HTMLElement>(`.m-tab-btn[data-m-view="${view}"]`);
    btn?.classList.remove('is-notice');
    const prev = this.glowTimers.get(`tab:${view}`);
    if (prev) {
      clearTimeout(prev);
      this.glowTimers.delete(`tab:${view}`);
    }
  }

  /** 同步移动端顶部属性条与底部 Tab 栏可见性、列数与新解锁提示 */
  private syncMobileChrome(state: GameState, initial: boolean): void {
    const u = state.unlockedHud;
    const stripWrap = document.querySelector<HTMLElement>('.m-strip-wrap');
    const hasTopStats = u.vitals || u.survival;
    if (stripWrap) stripWrap.hidden = !hasTopStats;

    const tabbar = document.querySelector<HTMLElement>('.m-tabbar');
    const packUnlocked = u.inventory;
    const areaUnlocked = u.objective || u.npc || u.map;
    const showTabbar = packUnlocked || areaUnlocked;

    if (tabbar) {
      tabbar.hidden = !showTabbar;
      // 动态列数：仅 行动|区域 -> 2 列；同时解锁背包 -> 3 列
      tabbar.classList.toggle('is-2col', !packUnlocked);
      tabbar.classList.toggle('is-3col', packUnlocked);
    }

    const packBtn = document.querySelector<HTMLElement>('.m-tab-btn[data-m-view="pack"]');
    const areaBtn = document.querySelector<HTMLElement>('.m-tab-btn[data-m-view="area"]');
    const actionBtn = document.querySelector<HTMLElement>('.m-tab-btn[data-m-view="action"]');
    if (packBtn) packBtn.hidden = !packUnlocked;
    if (areaBtn) areaBtn.hidden = !areaUnlocked;
    if (actionBtn) actionBtn.hidden = false;

    // 若当前所在面板被收起了，自动退回行动视图
    if (!showTabbar || (this.activeView === 'pack' && !packUnlocked) || (this.activeView === 'area' && !areaUnlocked)) {
      if (this.activeView !== 'action') this.setView('action', false);
      else this.syncViews(false);
    }

    // 新解锁模块在未打开的 Tab 中：给予克制的边缘呼吸高亮，点开即消
    if (this.hudInitialized && !initial) {
      const areaNewModules: HudModule[] = ['objective', 'npc', 'map', 'environment'];
      const hasNewArea = areaNewModules.some((m) => u[m] && !this.lastUnlockedHud[m] && !this.seenAreaModules.has(m));
      if (hasNewArea && this.activeView !== 'area' && areaBtn) {
        this.markTabNotice('area', areaBtn);
      }
      if (u.inventory && !this.lastUnlockedHud.inventory && !this.seenPackModules.has('inventory') && this.activeView !== 'pack' && packBtn) {
        this.markTabNotice('pack', packBtn);
      }
    }

    // 首次初始化时若正在行动视图，记录区域/背包当前已解锁状态为已读
    if (this.activeView === 'action') {
      // 保留最后解锁时间戳供下次对比
    }
    // 新解锁模块的入场动效必须在记录 lastUnlockedHud 之前判断（先比对再覆写，否则永远检测不到"新解锁"）
    if (!initial && this.hudInitialized) {
      const isNew = (m: HudModule) => u[m] && !this.lastUnlockedHud[m];
      if (isNew('survival')) this.playChromeReveal(this.survivalHost(), 'survival');
      if (isNew('vitals')) this.playChromeReveal(document.getElementById('m-stat-strip'), 'vitals');
      if (isNew('time')) this.playChromeReveal(document.getElementById('top-time'), 'time');
      if (isNew('environment')) this.playChromeReveal(document.getElementById('top-env'), 'top-env');
    }
    for (const m of Object.keys(u) as HudModule[]) {
      this.lastUnlockedHud[m] = u[m];
    }

    this.hudInitialized = true;
  }

  private survivalHost(): HTMLElement | null {
    return document.getElementById('m-survival-strip');
  }

  private playChromeReveal(el: HTMLElement | null, key: string): void {
    if (!el || !this.motionAllowed()) return;
    el.classList.remove('hud-mod-enter', 'hud-mod-glow');
    void el.offsetWidth;
    el.classList.add('hud-mod-enter', 'hud-mod-glow');
    const tKey = `chrome:${key}`;
    const prev = this.glowTimers.get(tKey);
    if (prev) clearTimeout(prev);
    this.glowTimers.set(tKey, setTimeout(() => {
      this.glowTimers.delete(tKey);
      el.classList.remove('hud-mod-enter', 'hud-mod-glow');
    }, 1280));
  }

  private markTabNotice(view: 'area' | 'pack', btn: HTMLElement): void {
    const prev = this.glowTimers.get(`tab:${view}`);
    if (prev) {
      clearTimeout(prev);
      this.glowTimers.delete(`tab:${view}`);
    }
    // 只在未打开该 Tab 且尚无提示时添加；呼吸动画播完自动停留在轻量边框，玩家点开即由 clearTabGlow 消除
    btn.classList.remove('is-notice');
    void btn.offsetWidth;
    btn.classList.add('is-notice');
  }

  /* ---------- 底部 4 格视图切换条的实时摘要 ---------- */
  private renderTabbar(state: GameState): void {
    const reg = this.engine.reg;
    const world = this.engine.currentNode().world;

    const packMeta = document.getElementById('m-tab-pack');
    if (packMeta) packMeta.textContent = `${occupiedPackSlots(state.inventory)}/${PACK_SLOTS}`;

    const safetyMeta = document.getElementById('m-tab-safety');
    if (safetyMeta) {
      if (!state.unlockedHud.environment) {
        safetyMeta.hidden = true;
        return;
      }
      safetyMeta.hidden = false;
      const safety = world?.intel.find((t) => t.keyKey === 'world.intel.key.safety') ?? world?.intel[0];
      if (safety) {
        const val = safety.cardValueKey
          ? reg.t(safety.cardValueKey)
          : safety.valueKey
            ? reg.t(safety.valueKey)
            : reg.t(safety.labelKey);
        safetyMeta.textContent = val;
        safetyMeta.className = `m-tab-meta m-tab-status tone-${safety.tone ?? 'neutral'}`;
      } else {
        safetyMeta.textContent = '—';
        safetyMeta.className = 'm-tab-meta m-tab-status';
      }
    }
  }

  /* ---------- 4 列紧凑属性带（仅核心属性，图标替代文字 + 数值） ---------- */
  private renderStrip(stats: Record<string, number>, initial: boolean, vitalsUnlocked = true): void {
    const reg = this.engine.reg;
    const host = document.getElementById('m-stat-strip');
    if (!host) return;
    host.hidden = !vitalsUnlocked;
    if (!vitalsUnlocked) return;
    const coreDefs = reg.coreStats();

    if (this.statRefs.size === 0 || !host.firstElementChild) {
      this.statRefs.clear();
      host.innerHTML = '';
      for (const def of coreDefs) {
        const val = stats[def.id] ?? def.initial;
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'm-stat-cell';
        el.dataset.statId = def.id;
        el.innerHTML = `
          <span class="m-stat-main-row">${iconMarkup({ name: def.icon ?? 'circle', size: 14, className: `stat-icon tone-${def.tone}` })}<span class="m-stat-val"><span class="stat-num-text" data-val="${val}">${val}</span></span></span>
          <span class="m-stat-bar"><span class="stat-ghost" data-tone="${def.tone}"></span><span class="stat-main" data-tone="${def.tone}"></span></span>
          <span class="stat-float-slot"></span>
        `;
        const mainFill = el.querySelector('.stat-main') as HTMLElement;
        const ghostFill = el.querySelector('.stat-ghost') as HTMLElement;
        const valText = el.querySelector('.stat-num-text') as HTMLElement;
        const pct = ((val - def.min) / (def.max - def.min || 1)) * 100;
        mainFill.style.width = `${pct}%`;
        ghostFill.style.width = `${pct}%`;
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          const cur = this.engine.store.getState().stats[def.id] ?? def.initial;
          this.toggleInfo(reg.t('ui.hud.stat_info', {
            name: reg.t(def.nameKey),
            value: cur,
            max: def.max,
            desc: reg.t(def.descKey),
          }));
        });
        this.statRefs.set(def.id, { root: el, valText, mainFill, ghostFill, value: val, ghostTimer: null });
        host.appendChild(el);
      }
      return;
    }

    for (const def of coreDefs) {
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

      if (!this.motionAllowed() || initial) {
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
        refs.ghostFill.style.transition = `width 380ms ${EASE}`;
        refs.ghostFill.style.width = `${pct}%`;
      }, 180);

      this.animateNumber(refs.valText, prev, next);
      this.spawnFloat(refs.root, delta, def.tone, isHarm);
    }
  }

  /* ---------- 生存指标细条带（仅 survival 模块解锁后显示，无图标，支持残影与浮标） ---------- */
  private survivalRefs = new Map<string, { root: HTMLElement; valText: HTMLElement; mainFill: HTMLElement; ghostFill: HTMLElement; value: number; ghostTimer: ReturnType<typeof setTimeout> | null }>();

  private renderSurvivalStrip(stats: Record<string, number>, unlocked: boolean): void {
    const host = document.getElementById('m-survival-strip');
    if (!host) return;
    if (!unlocked) {
      host.hidden = true;
      host.innerHTML = '';
      host.dataset.sig = '';
      this.survivalRefs.clear();
      return;
    }
    host.hidden = false;
    const reg = this.engine.reg;
    const defs = reg.survivalStats();
    const needBuild = this.survivalRefs.size !== defs.length || host.dataset.sig === '' || !host.firstElementChild;
    if (needBuild) {
      host.innerHTML = '';
      this.survivalRefs.clear();
      for (const def of defs) {
        const val = stats[def.id] ?? def.initial;
        const pct = Math.max(0, Math.min(100, ((val - def.min) / (def.max - def.min || 1)) * 100));
        const cell = document.createElement('div');
        cell.className = 'm-survival-cell';
        cell.dataset.statId = def.id;
        cell.innerHTML = `
          <div class="m-survival-main">
            <span class="m-survival-name">${escapeHtml(reg.t(def.nameKey))}</span>
            <span class="m-survival-val"><span class="stat-num-text" data-val="${val}">${val}</span></span>
          </div>
          <div class="m-survival-bar"><span class="stat-ghost" data-tone="${def.tone}" style="width:${pct}%"></span><span class="m-survival-fill" data-tone="${def.tone}" style="width:${pct}%"></span></div>
          <span class="stat-float-slot"></span>
        `;
        this.survivalRefs.set(def.id, {
          root: cell,
          valText: cell.querySelector('.stat-num-text') as HTMLElement,
          mainFill: cell.querySelector('.m-survival-fill') as HTMLElement,
          ghostFill: cell.querySelector('.stat-ghost') as HTMLElement,
          value: val,
          ghostTimer: null,
        });
        host.appendChild(cell);
      }
      host.dataset.sig = 'mounted';
      return;
    }

    for (const def of defs) {
      const refs = this.survivalRefs.get(def.id);
      if (!refs) continue;
      const next = stats[def.id] ?? def.initial;
      const prev = refs.value;
      if (next === prev) continue;
      refs.value = next;
      const pct = Math.max(0, Math.min(100, ((next - def.min) / (def.max - def.min || 1)) * 100));
      const prevPct = Math.max(0, Math.min(100, ((prev - def.min) / (def.max - def.min || 1)) * 100));
      const delta = next - prev;
      const isHarm = def.polarity === 'positive' && delta < 0;

      if (!this.motionAllowed()) {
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
        refs.ghostFill.style.transition = `width 380ms ${EASE}`;
        refs.ghostFill.style.width = `${pct}%`;
      }, 180);
      this.animateNumber(refs.valText, prev, next);
      this.spawnFloat(refs.root, delta, def.tone, isHarm);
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

  private spawnFloat(row: HTMLElement, delta: number, tone: string, isHarm: boolean): void {
    const slot = row.querySelector('.stat-float-slot') as HTMLElement | null;
    if (!slot) return;
    const el = document.createElement('span');
    const cls = isHarm ? 'tone-cinnabar' : tone === 'safe' ? 'tone-cinnabar-safe' : tone === 'arcane' ? 'tone-indigo' : 'tone-ink';
    el.className = `delta-pop ${cls}`;
    el.textContent = delta > 0 ? `+${delta}` : String(delta);
    slot.appendChild(el);
    const anim = el.animate(
      [{ transform: 'translate3d(0, 4px, 0)', opacity: 0 }, { transform: 'translate3d(0, -3px, 0)', opacity: 1, offset: 0.2 }, { transform: 'translate3d(0, -18px, 0)', opacity: 0 }],
      { duration: 540, easing: EASE },
    );
    anim.onfinish = () => el.remove();
  }

  private toggleInfo(text: string): void {
    if (this.infoText === text) {
      this.hideInfo();
      return;
    }
    this.infoText = text;
    const bar = document.getElementById('m-info-bar');
    if (bar) {
      bar.textContent = text;
      bar.hidden = false;
    }
  }

  private hideInfo(): void {
    this.infoText = '';
    const bar = document.getElementById('m-info-bar');
    if (bar) bar.hidden = true;
  }

  /* ---------- 右上角紧凑下拉系统菜单 ---------- */
  private toggleMenu(): void {
    this.menuOpen = !this.menuOpen;
    this.syncMenu();
  }

  private closeMenu(): void {
    if (!this.menuOpen) return;
    this.menuOpen = false;
    this.syncMenu();
  }

  private syncMenu(): void {
    const pop = document.getElementById('m-menu-pop');
    const btn = document.getElementById('btn-m-menu');
    if (pop) pop.hidden = !this.menuOpen;
    if (btn) {
      btn.classList.toggle('active', this.menuOpen);
      btn.setAttribute('aria-expanded', String(this.menuOpen));
    }
  }

  private removeDocClick(): void {
    if (this.docClickHandler) {
      document.removeEventListener('click', this.docClickHandler);
      this.docClickHandler = null;
    }
  }

  /* ---------- 中区原地视图切换 ---------- */
  private setView(view: MobileView, animate = true): void {
    if (this.activeView === view) return;
    this.activeView = view;
    if (view === 'area') {
      this.seenAreaModules = new Set<HudModule>();
      this.clearTabGlow('area');
    } else if (view === 'pack') {
      this.seenPackModules = new Set<HudModule>();
      this.clearTabGlow('pack');
    }
    this.hideInfo();
    this.closeMenu();
    this.syncViews(animate);
    if (view === 'action') {
      requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>('.center-inner');
        if (el) el.scrollTop = el.scrollHeight;
      });
    } else {
      const panel = document.getElementById(`m-panel-${view}`);
      if (panel) panel.scrollTop = 0;
    }
  }

  private syncViews(animate: boolean): void {
    const center = document.querySelector<HTMLElement>('.center-inner');
    if (center) {
      const show = this.activeView === 'action';
      center.hidden = !show;
      if (show) this.playViewEnter(center, animate);
    }

    const u = this.engine.store.getState().unlockedHud;
    (['pack', 'area'] as const).forEach((view) => {
      const panel = document.getElementById(`m-panel-${view}`);
      if (!panel) return;
      const allowed = view === 'pack' ? u.inventory : (u.objective || u.npc || u.map);
      const show = this.activeView === view && allowed;
      if (!allowed) panel.hidden = true;
      panel.hidden = !show;
      if (show) {
        this.renderPanel(view, this.engine.store.getState());
        this.playViewEnter(panel, animate);
      }
    });

    document.querySelectorAll<HTMLElement>('.m-tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mView === this.activeView);
    });
  }

  private playViewEnter(el: HTMLElement, animate: boolean): void {
    el.classList.remove('m-view-enter');
    if (!animate || !this.motionAllowed()) return;
    void el.offsetWidth;
    el.classList.add('m-view-enter');
  }

  private renderPanel(view: Exclude<MobileView, 'action'>, state: GameState): void {
    if (view === 'pack') this.renderPackPanel(state);
    else this.renderAreaPanel(state);
  }

  private renderPackPanel(state: GameState): void {
    const host = document.getElementById('m-panel-pack');
    if (!host) return;
    const reg = this.engine.reg;
    const traitsHtml =
      state.tags.length > 0
        ? `<section class="m-panel-section">
            <h2 class="m-view-caption">${escapeHtml(reg.t('ui.hud.tags_title'))}</h2>
            <div class="trait-chips">${state.tags
              .map((id) => {
                const t = reg.tags.tryGet(id);
                return t ? `<span class="trait-chip" data-tone="${t.tone}">${escapeHtml(reg.t(t.nameKey))}</span>` : '';
              })
              .join('')}</div>
          </section>`
        : '';
    host.innerHTML = `${traitsHtml}<div class="pack-grid m-panel-pack-grid">${this.buildPackGridHtml(state.inventory)}</div>`;
    host.querySelectorAll<HTMLElement>('.pack-slot.is-usable').forEach((el) => {
      el.addEventListener('click', () => {
        this.engine.dispatch({ type: 'USE_ITEM', itemId: el.dataset.itemId! });
      });
    });
  }

  private renderAreaPanel(state: GameState): void {
    const host = document.getElementById('m-panel-area');
    if (!host) return;
    const reg = this.engine.reg;
    const node = this.engine.currentNode();
    const w = node.world;

    const u = state.unlockedHud;
    const intel = u.environment
      ? (w?.intel ?? [])
          .map((t) => {
            const label = t.cardLabelKey ? reg.t(t.cardLabelKey) : t.keyKey ? reg.t(t.keyKey) : reg.t(t.labelKey);
            const value = t.cardValueKey ? reg.t(t.cardValueKey) : t.valueKey ? reg.t(t.valueKey) : '';
            return `<div class="intel-card"><span class="intel-card-label">${escapeHtml(label)}</span><span class="intel-card-val tone-${t.tone ?? 'neutral'}">${escapeHtml(value)}</span></div>`;
          })
          .join('')
      : '';
    const intelSection = u.environment && intel
      ? `<section class="m-panel-section" data-hud-module="environment">
          <h2 class="m-view-caption">${escapeHtml(reg.t('ui.hud.panel_world'))}</h2>
          <div class="intel-cards">${intel}</div>
        </section>`
      : '';
    const objKeys = state.objectiveKey ? [state.objectiveKey] : (w?.objectives ?? []);
    const objs = objKeys.map((k) => `<li>${escapeHtml(reg.t(k))}</li>`).join('');
    const objSection = u.objective && objs
      ? `<section class="m-panel-section" data-hud-module="objective">
          <h2 class="m-view-caption">${escapeHtml(reg.t('ui.hud.panel_objectives'))}</h2>
          <ul class="objective-list">${objs}</ul>
        </section>`
      : '';
    const npcRows = u.npc ? renderNpcRowsHtml(reg, state) : '';
    const npcSection = npcRows
      ? `<section class="m-panel-section" data-hud-module="npc">
          <h2 class="m-view-caption">${escapeHtml(reg.t('ui.hud.panel_npcs'))}</h2>
          <div class="npc-list">${npcRows}</div>
        </section>`
      : '';
    const mapSection = u.map
      ? `<section class="m-panel-section" data-hud-module="map">
          <h2 class="m-view-caption">${escapeHtml(reg.t('ui.hud.panel_exits'))}</h2>
          <div class="exit-list" id="m-exit-list"></div>
        </section>`
      : '';

    host.innerHTML = `${intelSection}${objSection}${npcSection}${mapSection}`;

    const listHost = host.querySelector<HTMLElement>('#m-exit-list');
    if (!listHost || !w) return;
    for (const ex of w.exits) {
      const condOk = ex.condition ? evaluateCondition(ex.condition, { state, reg: this.engine.reg }) : true;
      const labelHtml = ex.richLabelKey ? renderInlineRichHtml(reg, reg.t(ex.richLabelKey)) : escapeHtml(reg.t(ex.labelKey));
      const travelable =
        (state.unlockedHud.map || state.phase === 'world') &&
        !!ex.targetNodeId &&
        ex.targetNodeId !== node.id &&
        condOk &&
        this.engine.travelableExits(node).some((e) => e === ex);
      if (travelable && ex.targetNodeId) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'exit-row is-travel';
        const statusText = ex.statusKey ? reg.t(ex.statusKey) : reg.t('world.exitStatus.open');
        btn.innerHTML = `<span class="exit-name">${labelHtml}</span><span class="exit-tag tag-open">${iconMarkup({ name: 'arrow-right', size: 12 })}<span>${escapeHtml(statusText)}</span></span>`;
        btn.addEventListener('click', () => {
          this.engine.dispatch({ type: 'TRAVEL', nodeId: ex.targetNodeId! });
          this.setView('action');
        });
        listHost.appendChild(btn);
      } else {
        const row = document.createElement('div');
        row.className = 'exit-row is-locked';
        row.setAttribute('aria-disabled', 'true');
        const lockedText = ex.statusKey ? reg.t(ex.statusKey) : reg.t('world.exitStatus.fog_blocked');
        const openStatus = ex.statusKey === 'world.exitStatus.open';
        row.innerHTML = `<span class="exit-name">${labelHtml}</span><span class="exit-tag${openStatus ? ' tag-open' : ''}">${iconMarkup({ name: openStatus ? 'arrow-right' : 'lock', size: 12 })}<span>${escapeHtml(lockedText)}</span></span>`;
        listHost.appendChild(row);
      }
    }
  }

  private buildPackGridHtml(inventory: Record<string, number>): string {
    const reg = this.engine.reg;
    const entries = Object.entries(inventory).filter(([, n]) => n > 0).sort(([a], [b]) => a.localeCompare(b));
    const slots: string[] = [];
    for (const [itemId, count] of entries) {
      const item = reg.items.tryGet(itemId);
      const usable = !!item?.useEffects && item.useEffects.length > 0;
      const name = escapeHtml(item ? reg.t(item.nameKey) : itemId);
      const tone = item?.slotTone ?? 'neutral';
      const kind = item?.kindKey ? item.kindKey.split('.').pop() ?? '' : '';
      const inner = `<span class="pack-slot-head">${iconMarkup({ name: item?.icon ?? 'package', size: 16, className: 'pack-slot-icon' })}<span class="pack-slot-name">${name}</span></span><span class="pack-slot-count">×${count}</span>`;
      if (usable) {
        slots.push(`<button type="button" class="pack-slot is-usable" data-item-id="${escapeHtml(itemId)}" data-slot-tone="${tone}" data-kind="${escapeHtml(kind)}">${inner}</button>`);
      } else {
        slots.push(`<div class="pack-slot" data-item-id="${escapeHtml(itemId)}" data-slot-tone="${tone}" data-kind="${escapeHtml(kind)}">${inner}</div>`);
      }
    }
    for (let i = entries.length; i < PACK_SLOTS; i++) {
      slots.push('<div class="pack-slot is-empty" aria-hidden="true"></div>');
    }
    return slots.join('');
  }

  private motionAllowed(): boolean {
    const sysReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    return this.settings.get().motion && !sysReduced;
  }
}
