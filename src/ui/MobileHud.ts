import type { GameEngine } from '../core/GameEngine';
import type { SettingsManager } from '../core/SettingsManager';
import type { GameState } from '../core/types';
import type { HudModule } from '../core/defaults';
import { escapeHtml, openSavesModal, openSettingsModal } from './Modals';
import { openPartyModal } from './PartyModal';
import type { ModalHost } from './Modals';
import { runTitleTransition } from './TitleAtmosphere';
import { PACK_SLOTS } from './packConfig';
import { mainPackUsedSlots } from '../core/equipment';
import {
  bindEquipmentDelegation,
  renderBagExtensionHtml,
  renderQuestItemsSectionHtml,
  renderEquipmentGridHtml,
  renderMainPackGridHtml,
} from './equipmentView';
import { iconMarkup } from './components/Icon';
import { renderNpcRowsHtml } from './npcView';
import { renderObjectivesHtml, reconcileObjectiveList, usesQuestPanel } from './questView';
import { renderBuffBarHtml } from './hudExtras';
import { bindLocationDirectory, renderLocationDirectoryHtml } from './locationDirectory';
import { bindDragModeDelegation, renderDragModeSwitchHtml } from './dragControls';
import { formatStatDelta, formatStatValue, statPercent } from './statFormat';
import { corruptionStatDetailText, syncCorruptionStat } from './corruptionView';

interface StripStatRefs {
  root: HTMLElement;
  valText: HTMLElement;
  mainFill: HTMLElement;
  ghostFill: HTMLElement;
  value: number;
  ghostTimer: ReturnType<typeof setTimeout> | null;
}

const STAT_MAIN_MS = 950;
const STAT_GHOST_DELAY_MS = 420;
const STAT_GHOST_MS = 850;
const STAT_NUM_MS = 900;
const STAT_FLOAT_MS = 1400;
const EASE_STAT = 'cubic-bezier(0.33, 1, 0.68, 1)';

type MobileView = 'action' | 'pack' | 'area';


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
  private infoStatId: string | null = null;
  private statRefs = new Map<string, StripStatRefs>();
  private hudInitialized = false;
  private blackoutFrozen = false;
  private lastUnlockedHud: Partial<Record<HudModule, boolean>> = {};
  private seenAreaModules = new Set<HudModule>(['objective', 'npc', 'map', 'environment']);
  private seenPackModules = new Set<HudModule>();
  private glowTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private stripAnimation: Animation | null = null;

  constructor(
    private readonly engine: GameEngine,
    private readonly settings: SettingsManager,
    private readonly modalHost: ModalHost,
    private readonly onReturnTitle: () => void,
    private readonly interactionLocked: () => boolean = () => false,
    private readonly getState: () => GameState = () => engine.store.getState(),
  ) {}

  reset(): void {
    this.removeDocClick();
    this.stripAnimation?.cancel();
    this.stripAnimation = null;
    this.activeView = 'action';
    this.menuOpen = false;
    this.infoText = '';
    this.infoStatId = null;
    this.statRefs.clear();
    this.hudInitialized = false;
    this.lastUnlockedHud = {};
    this.seenAreaModules = new Set<HudModule>();
    this.seenPackModules = new Set<HudModule>();
    for (const t of this.glowTimers.values()) clearTimeout(t);
    this.glowTimers.clear();
  }

  bind(shell: HTMLElement): void {
    shell.querySelector('#btn-m-strip-toggle')?.addEventListener('click', () => {
      this.settings.update({ mobileHudCollapsed: !this.settings.get().mobileHudCollapsed });
      this.hideInfo();
      this.syncStripCollapse(true);
    });
    const menuBtn = shell.querySelector<HTMLElement>('#btn-m-menu');
    menuBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleMenu();
    });

    shell.querySelector('[data-m-act="codex"]')?.addEventListener('click', () => {
      this.closeMenu();
      this.modalHost.openCodex?.();
    });
    shell.querySelector('[data-m-act="party"]')?.addEventListener('click', () => {
      this.closeMenu();
      openPartyModal(this.modalHost, this.engine);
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
    this.syncStripCollapse();
  }

  close(): void {
    this.closeMenu();
    if (this.activeView !== 'action') this.setView('action', false);
  }

  isOpen(): boolean {
    return this.menuOpen || this.activeView !== 'action';
  }

  /** 黑幕遮挡期间冻结属性条/数字变化，揭开时统一结算 */
  setBlackoutFreeze(frozen: boolean): void {
    if (this.blackoutFrozen === frozen) return;
    this.blackoutFrozen = frozen;
    if (!frozen) this.refresh(this.getState());
  }

  refresh(state: GameState, initial = false): void {
    this.renderStrip(state.stats, initial, state.unlockedHud.vitals);
    const corruptionStat = this.statRefs.get('corruption')?.root;
    if (corruptionStat && (!this.blackoutFrozen || initial)) {
      syncCorruptionStat(this.engine.reg, state, corruptionStat);
      if (this.infoStatId === 'corruption' && this.infoText) {
        this.infoText = corruptionStatDetailText(this.engine.reg, state);
        const bar = document.getElementById('m-info-bar');
        if (bar) bar.textContent = this.infoText;
      }
    }
    this.renderSurvivalStrip(state.stats, state.unlockedHud.survival, initial);
    this.renderTabbar(state);
    this.syncMobileChrome(state, initial);
    this.renderMobileBuffBar(state);
    if (this.activeView !== 'action' && !this.interactionLocked()) this.renderPanel(this.activeView, state, initial);
  }

  private renderMobileBuffBar(state: GameState): void {
    const wrap = document.getElementById('m-survival-strip');
    if (!wrap) return;
    let bar = document.getElementById('m-buff-bar');
    const html = state.unlockedHud.survival ? renderBuffBarHtml(this.engine, state) : '';
    if (!html) {
      bar?.remove();
      return;
    }
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'm-buff-bar';
      bar.className = 'buff-bar is-mobile';
      bar.setAttribute('role', 'group');
      bar.setAttribute('aria-label', '当前状态效果');
      (wrap.closest('.m-stat-gauges') ?? wrap).insertAdjacentElement('afterend', bar);
    }
    if (bar.innerHTML !== html) {
      const scrollLeft = bar.scrollLeft;
      bar.innerHTML = html;
      bar.scrollLeft = scrollLeft;
    }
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
    const stripToggle = document.getElementById('btn-m-strip-toggle');
    if (stripToggle) stripToggle.hidden = !hasTopStats;
    this.syncStripCollapse();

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

  private syncStripCollapse(animate = false): void {
    const wrap = document.querySelector<HTMLElement>('.m-strip-wrap');
    const button = document.getElementById('btn-m-strip-toggle');
    if (!wrap || !button) return;
    const collapsed = this.settings.get().mobileHudCollapsed;
    const changed = wrap.classList.contains('is-collapsed') !== collapsed;
    const shouldAnimate = changed && animate && this.motionAllowed() && typeof wrap.animate === 'function';
    const from = shouldAnimate ? wrap.getBoundingClientRect().height : 0;
    if (changed) {
      this.stripAnimation?.cancel();
      wrap.classList.toggle('is-collapsed', collapsed);
      if (collapsed) {
        const progression = wrap.querySelector<HTMLDetailsElement>('.rpg-progress');
        if (progression) progression.open = false;
      }
    }
    button.setAttribute('aria-expanded', String(!collapsed));
    const label = collapsed ? '展开状态栏' : '收起状态栏';
    button.setAttribute('aria-label', label);
    button.title = label;
    if (shouldAnimate) {
      const to = wrap.getBoundingClientRect().height;
      this.stripAnimation = wrap.animate([
        { height: `${from}px`, overflow: 'clip' },
        { height: `${to}px`, overflow: 'clip' },
      ], { duration: 220, easing: EASE_STAT });
    }
  }

  private playChromeReveal(el: HTMLElement | null, key: string): void {
    if (!el || !this.motionAllowed()) return;
    el.classList.remove('hud-mod-enter', 'hud-mod-glow');
    void el.offsetWidth;
    el.classList.add('hud-mod-enter');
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
    if (packMeta) packMeta.textContent = `${mainPackUsedSlots(state)}/${PACK_SLOTS}`;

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

  /* ---------- 4 列属性带（图标 + 小字标签 / 数值 + 上限 / 轨道条，点按弹出说明） ---------- */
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
        const display = formatStatValue(def, val);
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'm-stat-cell';
        el.dataset.statId = def.id;
        el.setAttribute('aria-label', `${reg.t(def.nameKey)} ${display} / ${def.max}`);
        el.innerHTML = `
          <span class="m-stat-main-row">${iconMarkup({ name: def.icon ?? 'circle', size: 14, className: `stat-icon tone-${def.tone}` })}<span class="m-stat-name">${escapeHtml(reg.t(def.nameKey))}</span><span class="m-stat-val"><span class="stat-num-text" data-val="${val}">${display}</span><span class="m-stat-max">/${def.max}</span></span></span>
          <span class="m-stat-bar"><span class="stat-ghost" data-tone="${def.tone}"></span><span class="stat-main" data-tone="${def.tone}"></span></span>
          <span class="stat-float-slot"></span>
        `;
        if (def.id === 'corruption') {
          const status = document.createElement('span');
          status.className = 'corruption-stage';
          status.dataset.corruptionStatus = '';
          el.querySelector('.m-stat-name')?.append(status);
        }
        const mainFill = el.querySelector('.stat-main') as HTMLElement;
        const ghostFill = el.querySelector('.stat-ghost') as HTMLElement;
        const valText = el.querySelector('.stat-num-text') as HTMLElement;
        const pct = statPercent(def, val);
        mainFill.style.width = `${pct}%`;
        ghostFill.style.width = `${pct}%`;
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (def.id === 'corruption') {
            if (this.infoStatId === 'corruption') { this.hideInfo(); return; }
            this.toggleInfo(corruptionStatDetailText(reg, this.getState()));
            this.infoStatId = 'corruption';
            return;
          }
          this.infoStatId = null;
          const cur = this.getState().stats[def.id] ?? def.initial;
          this.toggleInfo(reg.t('ui.hud.stat_info', {
            name: reg.t(def.nameKey),
            value: formatStatValue(def, cur),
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
      if (next === prev || (this.blackoutFrozen && !initial)) continue;
      refs.value = next;
      refs.root.setAttribute('aria-label', `${reg.t(def.nameKey)} ${formatStatValue(def, next)} / ${def.max}`);
      const pct = statPercent(def, next);
      const prevPct = statPercent(def, prev);
      const delta = next - prev;
      const isHarm = (def.id === 'corruption' && delta > 0) || (def.polarity === 'positive' && delta < 0);

      if (!this.motionAllowed() || initial) {
        refs.mainFill.style.transition = 'none';
        refs.ghostFill.style.transition = 'none';
        refs.mainFill.style.width = `${pct}%`;
        refs.ghostFill.style.width = `${pct}%`;
        refs.valText.textContent = formatStatValue(def, next);
        refs.valText.dataset.val = String(next);
        continue;
      }

      const shownVal = Number(refs.valText.textContent) || prev;
      const shownPct = statPercent(def, shownVal);
      if (refs.ghostTimer) clearTimeout(refs.ghostTimer);
      refs.mainFill.style.transition = `width ${STAT_MAIN_MS}ms ${EASE_STAT}`;
      void refs.mainFill.offsetWidth;
      refs.mainFill.style.width = `${pct}%`;
      refs.ghostFill.style.transition = 'none';
      refs.ghostFill.style.width = `${Math.max(prevPct, shownPct)}%`;
      void refs.ghostFill.offsetWidth;
      refs.ghostTimer = setTimeout(() => {
        refs.ghostTimer = null;
        if (!refs.root.isConnected) return;
        refs.ghostFill.style.transition = `width ${STAT_GHOST_MS}ms ${EASE_STAT}`;
        refs.ghostFill.style.width = `${pct}%`;
      }, STAT_GHOST_DELAY_MS);

      this.animateNumber(refs.valText, prev, next, (value) => formatStatValue(def, value));
      const deltaText = formatStatDelta(def, delta);
      if (deltaText !== '0') this.spawnFloat(refs.root, deltaText, def.tone, isHarm);
    }
  }

  /* ---------- 生存指标细条带（图标、名称与数值，支持残影与浮标） ---------- */
  private survivalRefs = new Map<string, { root: HTMLElement; valText: HTMLElement; mainFill: HTMLElement; ghostFill: HTMLElement; value: number; ghostTimer: ReturnType<typeof setTimeout> | null }>();

  private renderSurvivalStrip(stats: Record<string, number>, unlocked: boolean, initial = false): void {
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
        const display = formatStatValue(def, val);
        const pct = statPercent(def, val);
        const cell = document.createElement('div');
        cell.className = 'm-survival-cell';
        cell.dataset.statId = def.id;
        cell.title = reg.t(def.nameKey);
        cell.setAttribute('role', 'group');
        cell.setAttribute('aria-label', `${reg.t(def.nameKey)} ${display}`);
        cell.innerHTML = `
          <div class="m-survival-main">
            ${iconMarkup({ name: def.icon ?? 'leaf', size: 14, className: `m-survival-icon stat-icon tone-${def.tone}` })}
            <span class="m-survival-name">${escapeHtml(reg.t(def.nameKey))}</span>
            <span class="m-survival-val"><span class="stat-num-text" data-val="${val}">${display}</span></span>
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
      if (next === prev || (this.blackoutFrozen && !initial)) continue;
      refs.value = next;
      const pct = statPercent(def, next);
      const prevPct = statPercent(def, prev);
      const delta = next - prev;
      const isHarm = def.polarity === 'positive' && delta < 0;
      refs.root.setAttribute('aria-label', `${reg.t(def.nameKey)} ${formatStatValue(def, next)}`);

      if (!this.motionAllowed()) {
        refs.mainFill.style.transition = 'none';
        refs.ghostFill.style.transition = 'none';
        refs.mainFill.style.width = `${pct}%`;
        refs.ghostFill.style.width = `${pct}%`;
        refs.valText.textContent = formatStatValue(def, next);
        refs.valText.dataset.val = String(next);
        continue;
      }

      const shownVal = Number(refs.valText.textContent) || prev;
      const shownPct = statPercent(def, shownVal);
      if (refs.ghostTimer) clearTimeout(refs.ghostTimer);
      refs.mainFill.style.transition = `width ${STAT_MAIN_MS}ms ${EASE_STAT}`;
      void refs.mainFill.offsetWidth;
      refs.mainFill.style.width = `${pct}%`;
      refs.ghostFill.style.transition = 'none';
      refs.ghostFill.style.width = `${Math.max(prevPct, shownPct)}%`;
      void refs.ghostFill.offsetWidth;
      refs.ghostTimer = setTimeout(() => {
        refs.ghostTimer = null;
        if (!refs.root.isConnected) return;
        refs.ghostFill.style.transition = `width ${STAT_GHOST_MS}ms ${EASE_STAT}`;
        refs.ghostFill.style.width = `${pct}%`;
      }, STAT_GHOST_DELAY_MS);
      this.animateNumber(refs.valText, prev, next, (value) => formatStatValue(def, value));
      const deltaText = formatStatDelta(def, delta);
      if (deltaText !== '0') this.spawnFloat(refs.root, deltaText, def.tone, isHarm);
    }
  }

  private animateNumber(el: HTMLElement, from: number, to: number, format: (value: number) => string = String): void {
    const prevRaf = Number(el.dataset.numRaf || '0');
    if (prevRaf) cancelAnimationFrame(prevRaf);
    el.dataset.val = String(to);
    if (from === to) {
      el.textContent = format(to);
      delete el.dataset.numRaf;
      return;
    }
    const duration = STAT_NUM_MS;
    const start = performance.now();
    const frame = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      el.textContent = format(from + (to - from) * eased);
      if (t < 1 && el.isConnected) el.dataset.numRaf = String(requestAnimationFrame(frame));
      else {
        el.textContent = format(to);
        delete el.dataset.numRaf;
      }
    };
    el.dataset.numRaf = String(requestAnimationFrame(frame));
  }

  private spawnFloat(row: HTMLElement, deltaText: string, tone: string, isHarm: boolean): void {
    const slot = row.querySelector('.stat-float-slot') as HTMLElement | null;
    if (!slot) return;
    const el = document.createElement('span');
    const cls = isHarm ? 'tone-cinnabar' : tone === 'safe' ? 'tone-cinnabar-safe' : tone === 'arcane' ? 'tone-indigo' : 'tone-ink';
    el.className = `delta-pop ${cls}`;
    el.textContent = deltaText;
    slot.appendChild(el);
    const anim = el.animate(
      [{ transform: 'translate3d(0, 4px, 0)', opacity: 0 }, { transform: 'translate3d(0, -2px, 0)', opacity: 1, offset: 0.16 }, { transform: 'translate3d(0, -8px, 0)', opacity: 1, offset: 0.55 }, { transform: 'translate3d(0, -16px, 0)', opacity: 0 }],
      { duration: STAT_FLOAT_MS, easing: EASE_STAT },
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
    this.infoStatId = null;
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
    if (this.interactionLocked() && view !== 'action') return;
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

    const u = this.getState().unlockedHud;
    (['pack', 'area'] as const).forEach((view) => {
      const panel = document.getElementById(`m-panel-${view}`);
      if (!panel) return;
      const allowed = view === 'pack' ? u.inventory : (u.objective || u.npc || u.map);
      const show = this.activeView === view && allowed;
      if (!allowed) panel.hidden = true;
      panel.hidden = !show;
      if (show) {
        if (!this.interactionLocked()) this.renderPanel(view, this.getState());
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

  private renderPanel(view: Exclude<MobileView, 'action'>, state: GameState, initial = false): void {
    if (view === 'pack') this.renderPackPanel(state);
    else this.renderAreaPanel(state, initial);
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
    const equipHtml = `<section class="m-panel-section">
      <h2 class="m-view-caption">${escapeHtml(reg.t('equipment.ui.wearing_title'))}</h2>
      <div class="equip-grid">${renderEquipmentGridHtml(this.engine)}</div>
    </section>`;
    const bagExtHtml = renderBagExtensionHtml(this.engine);
    const bagSection = bagExtHtml ? `<section class="m-panel-section">${bagExtHtml}</section>` : '';
    const questHtml = renderQuestItemsSectionHtml(this.engine);
    const questSection = questHtml ? `<section class="m-panel-section">${questHtml}</section>` : '';
    const packSection = `<section class="m-panel-section">
      <div class="m-pack-head">
        <h2 class="m-view-caption">${escapeHtml(reg.t('ui.hud.panel_pack'))}</h2>
        ${renderDragModeSwitchHtml(reg)}
        <span class="sec-rule"></span>
        <span class="pack-capacity">${escapeHtml(reg.t('ui.hud.pack_slots', { used: mainPackUsedSlots(state), total: PACK_SLOTS }))}</span>
      </div>
      <div class="pack-grid m-panel-pack-grid">${this.buildPackGridHtml(state.inventory)}</div>
    </section>`;
    host.innerHTML = `${traitsHtml}${equipHtml}${packSection}${bagSection}${questSection}`;
    bindDragModeDelegation();
    bindEquipmentDelegation(host, this.engine);
    host.querySelectorAll<HTMLElement>('.pack-slot.is-usable').forEach((el) => {
      if (el.dataset.equipItem) return;
      el.addEventListener('click', () => {
        if (this.interactionLocked()) return;
        const id = el.dataset.itemId!;
        if (this.engine.reg.items.get(id)?.useEffects?.length) this.engine.dispatch({ type: 'USE_ITEM', itemId: id });
        else this.engine.dispatch({ type: 'INSPECT_ITEM', itemId: id });
      });
    });
  }

  /** 目标全部退场/无目标时隐藏移动端目标区块（保留正在播放变绿退场动画的条目到动画结束） */
  syncObjectiveSectionVisibility(): void {
    const sec = document.querySelector<HTMLElement>('#m-panel-area [data-hud-module="objective"]');
    if (!sec) return;
    const list = sec.querySelector('ul.objective-list');
    if (!list || list.children.length === 0) sec.hidden = true;
  }

  private renderAreaPanel(state: GameState, initial = false): void {
    const host = document.getElementById('m-panel-area');
    if (!host) return;
    const reg = this.engine.reg;
    const w = this.engine.currentNode().world;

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
    const questPanel = usesQuestPanel(reg, state);
    const objs = renderObjectivesHtml(reg, state, w?.objectives ?? []);
    // 若抽屉已渲染过目标列表，保留正在播放退场动画的节点以便完整播放变绿消失
    const prevObjHost = host.querySelector('ul.objective-list');
    const objSection = u.objective
      ? `<section class="m-panel-section" data-hud-module="objective"${!prevObjHost && !objs ? ' hidden' : ''}>
          <h2 class="m-view-caption">${escapeHtml(reg.t('ui.hud.panel_objectives'))}</h2>
          <ul class="objective-list${questPanel ? ' quest-panel' : ''}">${prevObjHost ? prevObjHost.innerHTML : objs}</ul>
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
          <div class="loc-directory" id="m-exit-list"></div>
        </section>`
      : '';

    host.innerHTML = `${intelSection}${objSection}${npcSection}${mapSection}`;

    const mobileObjList = host.querySelector<HTMLElement>('ul.objective-list');
    if (mobileObjList) {
      const sec = mobileObjList.closest('section');
      const activeCount = reconcileObjectiveList(
        mobileObjList,
        objs,
        questPanel,
        state,
        !initial,
        this.motionAllowed(),
        () => {
          if (mobileObjList.children.length === 0 && sec) (sec as HTMLElement).hidden = true;
        },
      );
      if (sec && activeCount === 0 && mobileObjList.children.length === 0) (sec as HTMLElement).hidden = true;
    }

    const listHost = host.querySelector<HTMLElement>('#m-exit-list');
    if (!listHost || !w) return;
    listHost.innerHTML = renderLocationDirectoryHtml(this.engine, state);
    bindLocationDirectory(listHost, this.engine, () => this.setView('action'));
  }

  private buildPackGridHtml(_inventory: Record<string, number>): string {
    void _inventory;
    return renderMainPackGridHtml(this.engine);
  }

  private motionAllowed(): boolean {
    const sysReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    return this.settings.get().motion && !sysReduced;
  }
}
