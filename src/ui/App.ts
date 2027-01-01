import { JourneyView } from './JourneyView';
import { TimedAction } from './TimedAction';
import type { GameEngine } from '../core/GameEngine';
import type { SettingsManager } from '../core/SettingsManager';
import type { SoundPlayer } from '../core/SettingsManager';
import type { SoundManager } from '../core/audio/SoundManager';
import { MemoryStorageAdapter, type StorageAdapter } from '../core/SaveManager';
import type { BadgeView, GameState, NodeNaming, StatDef, ToneColor } from '../core/types';
import { HUD_MODULES } from '../core/defaults';
import type { HudModule } from '../core/defaults';
import { deriveEffectBadges } from '../core/effectBadges';
import { LogRenderer } from './LogRenderer';
import { AiStoryNotice, isPreviewSceneKey, previewSceneLog } from './AiStoryNotice';
import { renderPractice } from './PracticeView';
import { renderProgression } from './ProgressionView';
import { openFestivalCalendar, renderCalendarTimeHtml } from './FestivalCalendar';
import { renderFestivalSceneHtml } from './FestivalSceneView';
import { openShopModal } from './ShopModal';
import { EntityDetailController } from './EntityDetailCard';
import { renderInlineRichHtml } from './richInlineHtml';
import { annotateRichTokens } from '../core/text/richAnnotations';
import { openCodexModal } from './CodexModal';
import { CodexToastQueue } from './CodexToast';
import { getCodexUnreadCount } from '../core/glossary';
import { escapeHtml, formatTime, openSavesModal, openSettingsModal } from './Modals';
import type { ModalHost } from './Modals';
import { APP_VERSION } from '../core/version';
import { TitleAtmosphere, runTitleTransition } from './TitleAtmosphere';
import { MobileHud } from './MobileHud';
import { PACK_SLOTS } from './packConfig';
import { EQUIP_SLOTS, NOAH_BAG_ITEM_ID, mainPackUsedSlots } from '../core/equipment';
import {
  bindEquipmentDelegation,
  describeItemForTooltip,
  getMainPackSlots,
  itemRarityOf,
  renderBagExtensionHtml,
  renderQuestItemsSectionHtml,
  renderEquipmentGridHtml,
} from './equipmentView';
import { PLAYER_NAME_MAX_LENGTH } from '../core/defaults';
import { canExchangeLinaOffer, getLinaBarterOffers } from '../core/systems/linaBarter';
import { openOldParcel } from '../core/systems/npcEco';
import { renderNpcRowsHtml } from './npcView';
import { renderObjectivesHtml, reconcileObjectiveList, usesQuestPanel } from './questView';
import { renderBuffBarHtml, renderNoahCorruptionBarHtml } from './hudExtras';
import { ClimateStageReminders, isClimateHudVisible, renderClimateTopbarHtml } from './climateView';
import { bindLocationDirectory, renderLocationDirectoryHtml } from './locationDirectory';
import { CombatPanel } from './CombatPanel';
import { CombatPlayback } from './CombatPlayback';
import { openBulletinModal, openGiftModal, openOverflowLootModal, openStorageModal } from './featureModals';
import { bindDragModeDelegation, renderDragModeSwitchHtml } from './dragControls';
import { ensureAttitudeLockDelegation } from './attitudeView';
import { iconMarkup } from './components/Icon';
import { bindChoiceWarning } from './choiceWarning';
import { CHOICE_NEXT_SHARDS_SVG, iconMarkup as iconGeo } from './icons';
import { CenterMapPanel } from './CenterMapPanel';
import { StoryMapEffects, storySceneLog } from './StoryMapEffects';
import { openPortableCraftModal } from './PortableCraftModal';
import { openPartyModal } from './PartyModal';
import { CgDirector, CgGalleryStore } from './cg/CgGallery';
import { formatStatDelta, formatStatValue, statPercent } from './statFormat';
import { syncCorruptionStat } from './corruptionView';

type Screen = 'title' | 'game';

type LinaGoodsRow = {
  label: string;
  meta: string;
  enabled: boolean;
} & ({ kind: 'trade'; tradeId: string } | { kind: 'parcel' });

interface StatRowRefs {
  root: HTMLElement;
  valText: HTMLElement;
  mainFill: HTMLElement;
  ghostFill: HTMLElement;
  value: number;
  ghostTimer: ReturnType<typeof setTimeout> | null;
  numRaf: number | null;
}

const EASE_IMPACT = 'cubic-bezier(0.16, 1, 0.3, 1)';
const EASE_STAT = 'cubic-bezier(0.33, 1, 0.68, 1)';
const STAT_MAIN_MS = 950;
const STAT_GHOST_DELAY_MS = 420;
const STAT_GHOST_MS = 850;
const STAT_NUM_MS = 900;
const STAT_FLOAT_MS = 1400;

/**
 * 主 UI 控制器（纯表现层）：
 * - 标题页保留留白构图；游戏内采用高密度 100vh 锁屏三栏战术布局
 * - 只通过 engine.dispatch(Command) 驱动状态；只订阅 Store / EventBus 渲染
 */
export class App implements ModalHost {
  private screen: Screen = 'title';
  private modalOverlay: HTMLElement | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private currentToast: HTMLElement | null = null;
  private logRenderer: LogRenderer | null = null;
  private aiStoryNotice: AiStoryNotice | null = null;
  private logHost: HTMLElement | null = null;
  private entityDetail: EntityDetailController | null = null;
  private codexToast: CodexToastQueue | null = null;
  private combatPanel: CombatPanel | null = null;
  private centerMap: CenterMapPanel | null = null;
  private readonly journeyView: JourneyView;
  private readonly choiceAction = new TimedAction();
  private actionButton: HTMLElement | null = null;
  private readonly storyMapEffects = new StoryMapEffects();
  private choiceHost: HTMLElement | null = null;
  private choiceWarningEvents?: AbortController;
  private atmosphere = new TitleAtmosphere();
  private titleTransitioning = false;
  private currentViews: ReturnType<GameEngine['choiceViews']> = [];
  private statRefs = new Map<string, StatRowRefs>();
  private choiceRevealTimer: ReturnType<typeof setTimeout> | null = null;
  private choicesAwaitingText = false;
  private timedStoryVisible = false;
  private choicesDirty = true;
  private lastRenderedChoiceNode = '';
  private lastChoiceSig = '';
  private packTooltip: HTMLElement | null = null;
  private saveFeedbackTimer: ReturnType<typeof setTimeout> | null = null;
  private mobileHud: MobileHud;
  private readonly combatPlayback: CombatPlayback;
  private readonly climateReminders: ClimateStageReminders;
  private readonly cgDirector: CgDirector;
  private hudInitialized = false;
  private lastUnlockedHud: Partial<Record<HudModule, boolean>> = {};
  private moduleRevealTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private lastRightColVisible = false;
  private railRevealTimer: ReturnType<typeof setTimeout> | null = null;
  private hudRevealTimer: ReturnType<typeof setTimeout> | null = null;
  private blackoutTimer: ReturnType<typeof setTimeout> | null = null;
  private blackoutRevealTimer: ReturnType<typeof setTimeout> | null = null;
  private blackoutHoldTimer: ReturnType<typeof setTimeout> | null = null;
  private blackoutFreezing = false;
  private blackoutSnapshot: Record<string, number> | null = null;

  constructor(
    private readonly root: HTMLElement,
    private readonly engine: GameEngine,
    private readonly settings: SettingsManager,
    private readonly sound: SoundPlayer,
    private readonly soundMgr?: SoundManager,
    storage: StorageAdapter = new MemoryStorageAdapter(),
  ) {
    engine.saves.setStoryReadingProvider((state) => {
      if (state !== engine.store.getState() || this.screen !== 'game') return undefined;
      const node = engine.currentNode();
      const progress = this.logRenderer?.readingProgress();
      const startEntryId = this.logRenderer?.readingStartId();
      if (!progress || !state.log.some((entry) => entry.id === progress.entryId)) return undefined;
      return {
        ...progress,
        startEntryId,
        nodeId: node.id,
        mapEffectTriggered: this.storyMapEffects.presentation(state.runId, node, node.mapEffect ?? 'none').effect !== 'none',
      };
    });
    this.combatPlayback = new CombatPlayback(engine, () => this.screen === 'game');
    this.journeyView = new JourneyView(engine, () => this.screen === 'game' && !this.combatPlayback.busy && !this.modalOverlay &&
      !this.choiceAction.busy && !this.choicesAwaitingText && !this.logRenderer?.isTyping() && !engine.store.getState().pendingChoiceText);
    this.climateReminders = new ClimateStageReminders(engine.reg, (text) => this.notify(text, false, true));
    this.combatPlayback.subscribe(() => {
      if (this.screen !== 'game') return;
      this.refreshGameView();
      // 演出逐步推进时 Store 不会再写入，打开的详情也需要跟随快照。
      if (this.entityDetail?.isClimateOpen || this.entityDetail?.activeBuffId) this.entityDetail?.refreshPresentedState();
    });
    this.mobileHud = new MobileHud(engine, settings, this, () => this.renderTitle(), () => this.combatPlayback.busy, () => this.combatPlayback.getState());
    this.cgDirector = new CgDirector(engine.reg, new CgGalleryStore(storage), () => !!this.logRenderer?.isTyping());
  }

  mount(): void {
    this.applySettings();
    bindDragModeDelegation();
    this.settings.subscribe(() => this.applySettings());
    const blockDuringCombat = (event: Event) => {
      if (this.screen !== 'game' || !this.combatPlayback.busy) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('input, textarea, select, [contenteditable="true"], .modal-backdrop, .modal-sheet')) return;
      // 查看体温不提交战斗指令；数字快捷键仍由本轮输入锁拦截。
      if (target?.closest('[data-climate-detail], .entity-detail-card[data-entity-type="climate"]') &&
        (!(event instanceof KeyboardEvent) || event.key === ' ' || event.key === 'Enter')) return;
      if (event instanceof KeyboardEvent) {
        if (!/^[1-9]$/.test(event.key) && event.key !== ' ' && event.key !== 'Enter') return;
      } else if (!target?.closest('.game-columns, .m-panel, .split-qty-bar')) {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    document.addEventListener('click', blockDuringCombat, true);
    document.addEventListener('pointerdown', blockDuringCombat, true);
    document.addEventListener('keydown', blockDuringCombat, true);

    document.addEventListener('click', event => {
      if (this.choiceAction.busy && event.target instanceof Node && !this.actionButton?.contains(event.target)) this.choiceAction.cancel();
    }, true);

    this.engine.store.subscribe(() => {
      this.choiceAction.cancel();
      if (this.screen === 'game') this.refreshGameView();
    });

    // priority 高于引擎内置监听器（默认 0），在正文 push 之前就锁住选项区，
    // 避免先渲染出选项再被隐藏造成的闪烁
    this.engine.bus.on('NODE_ENTERED', () => {
      this.choiceAction.cancel();
      this.storyMapEffects.reset();
      this.centerMap?.clearPeek(true);
      this.timedStoryVisible = false;
      this.choicesDirty = true;
      this.entityDetail?.close();
      this.logRenderer?.prepareNewNode();
      this.holdChoicesUntilTextSettled();
    }, { priority: 100 });

    this.engine.bus.on('LOG_CLEARED', () => {
      this.timedStoryVisible = false;
      if (this.screen !== 'game') return;
      this.centerMap?.clearPeek(true);
      this.entityDetail?.close();
      this.logRenderer?.prepareNewNode();
      this.holdChoicesUntilTextSettled();
    }, { priority: 100 });

    // 跨过限时目标的保底点时显示救援正文，保持当前地点与阅读进度。
    this.engine.bus.on('TIMED_OBJECTIVE_UPDATED', ({ action, objectiveId }) => {
      if (action !== 'completed' || this.screen !== 'game') return;
      const def = this.engine.reg.timedObjectives.tryGet(objectiveId);
      const guaranteed = this.engine.store.getState().timedObjectives?.[objectiveId]?.completedBy === 'guarantee';
      if (!def?.completeEffects?.some((e) => e.type === 'emitLog') &&
        !(guaranteed && def?.guaranteeEffects?.some((e) => e.type === 'emitLog'))) return;
      this.timedStoryVisible = true;
      this.logHost?.removeAttribute('hidden');
    });
    this.engine.bus.on('TEXT_RENDER_REQUEST', ({ entry }) => {
      if (this.screen === 'game' && this.logRenderer) {
        this.holdChoicesUntilTextSettled();
        this.logRenderer.push(entry);
        // 读档提示沿用上一条 seq，日志会忽略它；不能留下无人释放的阅读锁。
        if (!this.logRenderer.isTyping()) {
          this.releaseChoicesWithStagger();
          this.renderJourney();
        }
      }
    });

    this.engine.bus.on('GAME_STARTED', () => this.resetClimateDisplay(), { priority: 110 });
    this.engine.bus.on('GAME_STARTED', () => this.journeyView.dispose(), { priority: 110 });
    this.engine.bus.on('GAME_STARTED', () => this.choiceAction.cancel(), { priority: 110 });
    this.engine.bus.on('COMBAT_PLAYBACK_CHANGED', ({ cancelled }) => {
      if (cancelled) this.resetClimateDisplay();
    });
    this.engine.bus.on('COMBAT_PRESENTATION_CANCELLED', () => this.resetClimateDisplay(), { priority: 110 });
    this.engine.bus.on('LOAD_COMPLETED', () => {
      this.choiceAction.cancel();
      this.journeyView.dispose();
      this.storyMapEffects.reset();
      this.resetClimateDisplay();
      this.timedStoryVisible = false;
      const state = this.engine.store.getState();
      if (this.screen !== 'game') {
        this.screen = 'game';
        this.centerMap?.unmount();
        this.renderGameShell(Boolean(state.pendingChoiceText));
      } else {
        this.centerMap?.resetHistory();
      }
      this.choicesDirty = true;
      this.restoreStoryLog(true);
      this.refreshGameView(true);
      if ((state.pendingLoot ?? []).length > 0) {
        openOverflowLootModal(this, this.engine);
      }
    });

    this.engine.bus.on('LOOT_OVERFLOW', () => {
      openOverflowLootModal(this, this.engine);
    });

    this.engine.bus.on('CHOICE_SELECTED', ({ risk }) => {
      this.timedStoryVisible = false;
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
    this.engine.bus.on('UI_TOAST', ({ textKey }) => {
      this.notify(this.engine.reg.t(textKey), true);
    });
    this.engine.bus.on('CINEMATIC_BLACKOUT', ({ duration }) => {
      this.playBlackout(duration);
    });
    this.engine.bus.on('CG_REQUESTED', ({ cgId }) => {
      this.cgDirector.request(cgId);
    });
    this.engine.bus.on('MAP_PEEK_REQUESTED', ({ nodeId, duration, returnAfter }) => {
      this.centerMap?.peek(nodeId, { duration, returnAfter });
    });
    this.engine.bus.on('MAP_PEEK_CLEARED', () => {
      this.centerMap?.clearPeek();
    });

    this.entityDetail = new EntityDetailController(
      this.engine,
      this.engine.reg,
      () => this.motionEnabled(),
      (entryId) => {
        // 确保对应词条已解锁后再打开图鉴面板
        if (!this.engine.store.getState().codex?.entries[entryId]) {
          this.engine.effects.dispatch([{ type: 'unlockGlossary', entryId }]);
        }
        this.openCodex(entryId);
      },
      () => this.combatPlayback.getState(),
    );
    ensureAttitudeLockDelegation();
    document.addEventListener('click', (ev) => {
      const target = ev.target as HTMLElement | null;
      if (!this.entityDetail) return;
      if (target?.closest('.attitude-lock-btn, .attitude-cap-tip, .entity-detail-card, .codex-modal-sheet, .split-qty-bar')) return;
      const row = target?.closest<HTMLElement>('.npc-row[data-entity-id]');
      if (!row) return;
      this.entityDetail.openFor(row, 'pinned');
    });
    document.addEventListener('click', (ev) => {
      const target = ev.target as HTMLElement | null;
      const qHead = target?.closest<HTMLButtonElement>('.quest-item-head');
      if (qHead) {
        const item = qHead.closest<HTMLElement>('.quest-item');
        if (!item) return;
        const willOpen = !item.classList.contains('is-open');
        item.classList.toggle('is-open', willOpen);
        qHead.setAttribute('aria-expanded', String(willOpen));
        return;
      }
      const climateBtn = target?.closest<HTMLElement>('button[data-climate-detail]');
      if (climateBtn && this.screen === 'game') {
        ev.preventDefault();
        ev.stopPropagation();
        this.entityDetail?.openClimateFor(climateBtn);
        return;
      }
      const buffBtn = target?.closest<HTMLElement>('button.buff-tag[data-buff-id]');
      if (!buffBtn || !this.entityDetail) return;
      ev.preventDefault();
      ev.stopPropagation();
      this.entityDetail.openBuffFor(buffBtn, buffBtn.dataset.buffId!);
    }, true);
    this.engine.bus.on('CODEX_UPDATED', () => this.syncCodexEntry());
    this.engine.bus.on('CODEX_READ', () => this.syncCodexEntry());

    this.codexToast = new CodexToastQueue(
      this.engine,
      this.engine.reg,
      (entryId) => this.openCodex(entryId),
      () => this.motionEnabled(),
    );

    window.addEventListener('keydown', (e) => this.handleKeydown(e));
    // 全局按钮 hover / click 音效委托（覆盖标题页、剧情选项、顶栏、弹窗等全部可交互按钮）
    let lastHoverBtn: Element | null = null;
    document.addEventListener('pointerover', (e) => {
      const btn = (e.target as HTMLElement | null)?.closest('button:not(:disabled), .npc-row, .loc-row.is-travel');
      if (!btn) { lastHoverBtn = null; return; }
      if (btn === lastHoverBtn) return;
      lastHoverBtn = btn;
      this.soundMgr?.play('ui_hover');
    }, { passive: true });
    document.addEventListener('pointerout', (e) => {
      if (!lastHoverBtn) return;
      const related = e.relatedTarget as Node | null;
      if (!related || !lastHoverBtn.contains(related)) lastHoverBtn = null;
    }, { passive: true });
    document.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement | null)?.closest('button:not(:disabled), .npc-row, .loc-row.is-travel');
      if (!btn || btn.id === 'btn-sound-toggle' || btn.id === 'btn-m-sound-toggle') return;
      this.soundMgr?.play('ui_click');
    }, true);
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
    this.soundMgr?.setBgmVolume(s.bgmVolume);
    this.soundMgr?.setSfxVolume(s.sfxVolume);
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
    this.resetClimateDisplay();
    this.combatPlayback.cancel();
    this.journeyView.dispose();
    this.choiceAction.cancel();
    this.centerMap?.unmount();
    this.centerMap = null;
    this.combatPanel?.unmount();
    this.combatPanel = null;
    this.choiceWarningEvents?.abort();
    this.entityDetail?.close();
    this.cgDirector.close();
    this.codexToast?.clear();
    this.logRenderer?.dispose();
    this.logRenderer = null;
    this.aiStoryNotice = null;
    this.statRefs.clear();
    this.packTooltip = null;
    this.clearSaveFeedback();
    this.clearTransientEffects();
    this.mobileHud.reset();
    const reg = this.engine.reg;
    const hasSave = this.engine.saves.latestSlot() !== null;

    this.root.innerHTML = '';
    const wrap = document.createElement('div');
    wrap.className = 'title-page';
    wrap.innerHTML = `
      <section class="title-group">
        <div class="title-mask clip-reveal">
          <img class="title-logo" src="/images/logo.png" alt="${escapeHtml(reg.t('ui.game.title'))}" draggable="false" />
        </div>
        <nav class="title-index" id="title-menu" aria-label="${escapeHtml(reg.t('ui.game.title'))}"></nav>
      </section>
      <span class="title-masthead-ver clip-reveal">v${escapeHtml(APP_VERSION.split('-')[0])}</span>
    `;
    const menu = wrap.querySelector<HTMLElement>('#title-menu')!;

    const makeItem = (
      label: string,
      onClick: () => void,
      opts?: { id?: string; withTransition?: boolean },
    ) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sweep-btn title-sub-row';
      if (opts?.id) b.id = opts.id;
      b.innerHTML = `<span class="sweep-label">${escapeHtml(label)}</span>`;
      b.addEventListener('click', () => {
        closeDropdown();
        if (opts?.withTransition) this.leaveTitleWithTransition(onClick);
        else onClick();
      });
      return b;
    };

    const actionBar = document.createElement('div');
    actionBar.className = 'title-action-bar';

    const primaryBtn = document.createElement('button');
    primaryBtn.type = 'button';
    primaryBtn.className = 'sweep-btn title-row is-lead';
    primaryBtn.id = hasSave ? 'btn-continue' : 'btn-new-game';
    primaryBtn.innerHTML = `<span class="sweep-label">${escapeHtml(reg.t(hasSave ? 'ui.menu.continue' : 'ui.menu.new_game'))}</span><span class="title-lead-shards" aria-hidden="true">${CHOICE_NEXT_SHARDS_SVG}</span>`;
    primaryBtn.addEventListener('click', () => {
      this.leaveTitleWithTransition(() => {
        if (hasSave) this.dispatchContinueGame();
        else this.dispatchNewGame();
      });
    });

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'sweep-btn title-more-btn';
    toggleBtn.id = 'btn-title-more';
    toggleBtn.setAttribute('aria-label', reg.t('ui.hud.act_menu'));
    toggleBtn.setAttribute('aria-expanded', 'false');
    toggleBtn.innerHTML = `<span class="sweep-label title-more-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square"><line class="menu-line line-top" x1="3" y1="6" x2="21" y2="6"/><line class="menu-line line-mid" x1="3" y1="12" x2="21" y2="12"/><line class="menu-line line-bot" x1="3" y1="18" x2="21" y2="18"/></svg></span>`;

    const dropdown = document.createElement('div');
    dropdown.className = 'title-dropdown';
    dropdown.hidden = true;

    if (hasSave) {
      dropdown.appendChild(makeItem(reg.t('ui.menu.new_game'), () => this.dispatchNewGame(), {
        id: 'btn-new-game', withTransition: true,
      }));
    }
    dropdown.appendChild(makeItem(reg.t('ui.menu.saves'), () => {
      openSavesModal(this, this.engine, this.engine.saves, reg, false);
    }, { id: 'btn-open-saves', withTransition: false }));
    dropdown.appendChild(makeItem(reg.t('ui.menu.settings'), () => {
      openSettingsModal(this, this.settings, reg);
    }, { id: 'btn-open-settings', withTransition: false }));

    let dropdownCloseTimer: number | null = null;
    const closeDropdown = () => {
      if (dropdown.hidden) return;
      dropdown.classList.remove('is-open');
      toggleBtn.setAttribute('aria-expanded', 'false');
      if (dropdownCloseTimer !== null) window.clearTimeout(dropdownCloseTimer);
      dropdownCloseTimer = window.setTimeout(() => {
        dropdownCloseTimer = null;
        if (!dropdown.classList.contains('is-open')) dropdown.hidden = true;
      }, 170);
    };

    toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !dropdown.classList.contains('is-open');
      if (willOpen) {
        if (dropdownCloseTimer !== null) {
          window.clearTimeout(dropdownCloseTimer);
          dropdownCloseTimer = null;
        }
        dropdown.hidden = false;
        void dropdown.offsetWidth;
        dropdown.classList.add('is-open');
        toggleBtn.setAttribute('aria-expanded', 'true');
      } else {
        closeDropdown();
      }
    });

    wrap.addEventListener('click', (e) => {
      if (!dropdown.hidden && !menu.contains(e.target as Node)) closeDropdown();
    });

    actionBar.append(primaryBtn, toggleBtn);
    menu.appendChild(actionBar);
    menu.appendChild(dropdown);

    menu.addEventListener('keydown', (e) => {
      if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const items = Array.from(menu.querySelectorAll<HTMLButtonElement>('.title-action-bar button, .title-dropdown.is-open button'));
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
    toggleBtn.style.setProperty('--clip-delay', '60ms');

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
    this.journeyView.dispose();
    this.choiceAction.cancel();
    this.storyMapEffects.reset();
    this.entityDetail?.close();
    this.logRenderer?.dispose();
    this.logRenderer = null;
    this.aiStoryNotice = null;
    this.choicesAwaitingText = false;
    this.clearChoiceRevealTimer();
    this.clearSaveFeedback();
    this.clearTransientEffects();
    this.statRefs.clear();
    this.choicesDirty = true;
    this.lastRenderedChoiceNode = '';
    this.lastChoiceSig = '';
    const reg = this.engine.reg;
    const shellState = this.engine.store.getState();
    this.hudInitialized = false;
    this.lastUnlockedHud = {};
    this.lastRightColVisible = false;
    if (this.railRevealTimer) {
      clearTimeout(this.railRevealTimer);
      this.railRevealTimer = null;
    }
    this.clearModuleRevealTimers();
    const anyHud = HUD_MODULES.some((m) => shellState.unlockedHud[m]);
    this.root.innerHTML = '';
    const shell = document.createElement('div');
    shell.className = 'game-page' + (anyHud ? '' : ' is-hud-locked');
    shell.id = 'game-shell';

    shell.innerHTML = `
      <header class="game-topbar">
        <div class="topbar-left">
          <button type="button" class="top-time" id="top-time" data-hud-module="time" aria-haspopup="dialog" hidden></button>
          <span class="top-wallet" id="top-wallet" role="status" aria-live="polite" aria-atomic="true" hidden></span>
          <button type="button" class="top-climate" id="top-climate" data-climate-detail="weather" data-hud-module="environment" title="${escapeHtml(reg.t('climate.detail.open'))}" hidden></button>
          <div class="top-env" id="top-env" data-hud-module="environment" hidden></div>
        </div>
        <div class="m-menu-wrap">
          <button type="button" class="top-link m-strip-toggle" id="btn-m-strip-toggle" aria-label="收起状态栏" aria-expanded="true" aria-controls="m-status-strip" hidden><svg class="ui-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg></button>
          <button type="button" class="top-link m-sound-btn" id="btn-m-sound-toggle" aria-label="声音"></button>
          <button type="button" class="top-link m-menu-trigger" id="btn-m-menu" aria-label="${escapeHtml(reg.t('ui.hud.act_menu'))}" aria-expanded="false" aria-controls="m-menu-pop">${iconMarkup({ name: 'list', size: 14 })}<span class="top-link-text">${escapeHtml(reg.t('ui.hud.act_menu'))}</span></button>
          <div class="m-menu-pop" id="m-menu-pop" hidden>
            <button type="button" class="m-menu-item m-menu-codex" data-m-act="codex" hidden><span class="m-menu-codex-label">${escapeHtml(reg.t('glossary.codex.title'))}</span><span class="m-menu-codex-count" data-codex-count hidden></span></button>
            <button type="button" class="m-menu-item" data-m-act="party">编队</button>
            <button type="button" class="m-menu-item" data-m-act="save">${escapeHtml(reg.t('ui.hud.act_save'))}</button>
            <button type="button" class="m-menu-item" data-m-act="saves">${escapeHtml(reg.t('ui.hud.act_saves'))}</button>
            <button type="button" class="m-menu-item" data-m-act="settings">${escapeHtml(reg.t('ui.hud.act_settings'))}</button>
            <button type="button" class="m-menu-item" data-m-act="title">${escapeHtml(reg.t('ui.hud.act_title'))}</button>
          </div>
        </div>
        <nav class="top-links desktop-top-links">
          <button type="button" class="top-link sound-toggle-btn" id="btn-sound-toggle" aria-label="声音" title="声音"></button>
          <button type="button" class="top-link" id="btn-top-party">${iconMarkup({ name: 'users', size: 14 })}<span class="top-link-text">队伍</span></button>
          <button type="button" class="top-link" id="btn-top-craft">${iconMarkup({ name: 'list', size: 14 })}<span class="top-link-text">制作</span></button>
          <button type="button" class="top-link" id="btn-top-codex" hidden>${iconMarkup({ name: 'book-open', size: 14 })}<span class="top-link-text">${escapeHtml(reg.t('glossary.codex.title'))}</span><span class="top-link-count" id="btn-top-codex-count" hidden></span></button>
          <button type="button" class="top-link" id="btn-top-save">${iconMarkup({ name: 'floppy-disk', size: 14 })}<span class="top-link-text">${escapeHtml(reg.t('ui.hud.act_save'))}</span></button>
          <button type="button" class="top-link" id="btn-top-saves">${iconMarkup({ name: 'archive', size: 14 })}<span class="top-link-text">${escapeHtml(reg.t('ui.hud.act_saves'))}</span></button>
          <button type="button" class="top-link" id="btn-top-settings">${iconMarkup({ name: 'gear-six', size: 14 })}<span class="top-link-text">${escapeHtml(reg.t('ui.hud.act_settings'))}</span></button>
          <button type="button" class="top-link" id="btn-top-title">${iconMarkup({ name: 'house', size: 14 })}<span class="top-link-text">${escapeHtml(reg.t('ui.hud.act_title'))}</span></button>
        </nav>
      </header>

      <section class="m-strip-wrap" id="m-status-strip">
        <div class="m-stat-gauges">
          <div class="m-stat-strip" id="m-stat-strip"></div>
          <div class="m-survival-strip" id="m-survival-strip" hidden></div>
        </div>
        <div class="m-info-bar" id="m-info-bar" hidden></div>
        <div id="mobile-progression" hidden></div>
      </section>

      <div class="game-columns">
        <aside class="hud-col left-col" id="left-rail">
          <section class="col-section" id="vitals-section" data-hud-module="vitals" hidden>
            <div class="stat-list" id="stat-list"></div>
            <div id="desktop-progression" hidden></div>
          </section>
          <section class="col-section" id="survival-section" data-hud-module="survival" hidden>
            <div class="survival-stats" id="survival-stats"></div>
            <div class="buff-bar" id="buff-bar" role="group" aria-label="当前状态效果" hidden></div>
          </section>
          <section class="col-section" id="traits-section" hidden>
            <h2 class="col-caption">${escapeHtml(reg.t('ui.hud.tags_title'))}<span class="sec-rule"></span></h2>
            <div class="trait-chips" id="trait-chips"></div>
          </section>
          <section class="col-section equipment-section" id="equipment-section" data-hud-module="inventory" hidden>
            <h2 class="col-caption">${escapeHtml(reg.t('equipment.ui.wearing_title'))}<span class="sec-rule"></span><span class="sec-meta" id="equip-count"></span></h2>
            <div class="equip-grid" id="equipment-grid"></div>
          </section>
          <section class="col-section pack-section" id="pack-section" data-hud-module="inventory" hidden>
            <div class="pack-head">
              <h2 class="col-caption">${escapeHtml(reg.t('ui.hud.panel_pack'))}</h2>
              ${renderDragModeSwitchHtml(reg)}
              <span class="sec-rule"></span>
              <span class="pack-capacity" id="pack-capacity"></span>
            </div>
            <div class="pack-scroll">
              <div class="pack-grid" id="pack-list"></div>
              <div class="bag-extension" id="bag-extension" hidden></div>
              <div class="bag-extension" id="quest-items" hidden></div>
            </div>
          </section>
        </aside>

        <main class="hud-center" id="reading-area">
          <div class="center-inner">
            <h1 class="scene-title" id="scene-title"></h1>
            <section class="festival-scene" id="festival-scene" hidden></section>
            <div class="log-stream" id="log-box"></div>
            <div id="practice-host" hidden></div>
            <section class="journey-view" id="journey-host" hidden></section>
            <section class="action-dock" id="decision-zone">
              <div class="choice-stream" id="choice-list"></div>
            </section>
          </div>
          <section class="m-panel" id="m-panel-pack" hidden></section>
          <section class="m-panel" id="m-panel-area" hidden></section>
        </main>

        <aside class="hud-col right-col" id="right-rail">
          <section class="col-section" id="intel-section" data-hud-module="environment" hidden>
            <h2 class="col-caption">${escapeHtml(reg.t('ui.hud.panel_world'))}<span class="sec-rule"></span></h2>
            <div class="intel-cards" id="world-intel"></div>
          </section>
          <section class="col-section" id="objective-section" data-hud-module="objective" hidden>
            <h2 class="col-caption">${escapeHtml(reg.t('ui.hud.panel_objectives'))}<span class="sec-rule"></span></h2>
            <ul class="objective-list" id="world-objectives"></ul>
          </section>
          <section class="col-section" id="npc-section" data-hud-module="npc" hidden>
            <h2 class="col-caption">${escapeHtml(reg.t('ui.hud.panel_npcs'))}<span class="sec-rule"></span></h2>
            <div class="npc-list" id="npc-list"></div>
            <div class="noah-corruption-slot" id="noah-corruption-slot"></div>
          </section>
          <section class="col-section exits-section" id="exits-section" data-hud-module="map" hidden>
            <h2 class="col-caption">${escapeHtml(reg.t('ui.hud.panel_exits'))}<span class="sec-rule"></span></h2>
            <div class="loc-directory" id="world-exits"></div>
          </section>
        </aside>
      </div>

      <nav class="m-tabbar" aria-label="${escapeHtml(reg.t('ui.hud.tabbar_label'))}">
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

    const soundBtns = Array.from(shell.querySelectorAll<HTMLButtonElement>('#btn-sound-toggle, #btn-m-sound-toggle'));
    const syncIcons = () => {
      const html = iconGeo(this.soundMgr?.isMuted() ? 'sound_off' : 'sound_on');
      for (const b of soundBtns) b.innerHTML = html;
    };
    syncIcons();
    for (const b of soundBtns) {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        this.soundMgr?.toggleMuted();
        syncIcons();
        this.soundMgr?.play('ui_click');
      });
    }

    bindEquipmentDelegation(shell, this.engine);
    this.logHost = shell.querySelector('#log-box');
    this.choiceHost = shell.querySelector('#choice-list');
    this.aiStoryNotice = new AiStoryNotice(reg);
    this.logRenderer = new LogRenderer(this.logHost!, {
      decorateEntry: (el, entry) => this.aiStoryNotice?.decorate(el, entry),
      onEntryProgress: (entry, visibleCount, mode) => {
        if (this.engine.currentNode().textEffects?.length) {
          this.engine.dispatch({ type: 'REVEAL_STORY_TEXT', entryId: entry.id, visibleChars: visibleCount });
        }
        const state = this.engine.store.getState();
        const node = this.engine.currentNode();
        if (this.storyMapEffects.reveal(state.runId, node, entry, visibleCount, mode)) {
          this.refreshGameView();
        }
        const cue = this.storyMapEffects.revealFocus(state.runId, node, entry, visibleCount, mode);
        if (cue) {
          this.engine.dispatch({ type: 'REVEAL_STORY_TEXT', entryId: entry.id, visibleChars: visibleCount });
          if (!this.centerMap) this.refreshGameView();
          this.centerMap?.showStoryCue(cue);
        }
      },
      onSettled: () => {
        this.centerMap?.clearStoryLandmark(true);
        if (this.engine.store.getState().pendingChoiceText) {
          this.engine.dispatch({ type: 'FINISH_CHOICE_TEXT' });
        }
        this.cgDirector.resume();
        this.choicesAwaitingText = false;
        this.releaseChoicesWithStagger();
        this.renderJourney();
        this.scrollMobileReadingToBottom(true);
      },
      // LogRenderer 已在自身容器内完成可见性滚动；移动端外层滚动由 onSettled 统一收尾
      onScroll: () => {},
    }, {
      isInteractive: (token) => this.entityDetail?.isTokenInteractive(token) ?? false,
      annotateTokens: (tokens) => annotateRichTokens(reg, tokens),
    });
    this.logRenderer.configure({ speed: this.settings.get().textSpeed, motion: this.motionEnabled() });

    shell.querySelector('#btn-top-codex')?.addEventListener('click', () => this.openCodex());
    shell.querySelector('#btn-top-party')?.addEventListener('click', () => {
      openPartyModal(this, this.engine);
    });
    shell.querySelector('#top-time')?.addEventListener('click', () => openFestivalCalendar(this, this.engine));
    shell.querySelector('#btn-top-craft')?.addEventListener('click', () => {
      openPortableCraftModal(this, this.engine);
    });
    this.syncCodexEntry();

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

    this.restoreStoryLog(replayRecent);
    this.refreshGameView(true);
    requestAnimationFrame(() => this.scrollMobileReadingToBottom(false));
  }

  private restoreStoryLog(replayRecent: boolean): void {
    const state = this.engine.store.getState();
    const { log } = state;
    const node = this.engine.currentNode();
    const reading = state.storyReading?.nodeId === node.id ? state.storyReading : undefined;
    const scene = storySceneLog(node, log, reading?.startEntryId);
    const progress = reading && scene.some((entry) => entry.id === reading.entryId) ? reading : undefined;
    if (node.mapEffectTrigger || progress) {
      // 缺少阅读位置的旧存档从完整场景开头重读，未到触发文字前保持无扩散。
      if (progress) this.storyMapEffects.restore(state.runId, node, progress);
      else this.storyMapEffects.reset();
      this.logRenderer?.restoreReading(scene, progress);
      return;
    }
    const preview = previewSceneLog(log);
    if (preview) {
      this.logRenderer?.reset(preview, false, preview.length);
    } else {
      this.logRenderer?.reset(replayRecent ? log.slice(-6) : log, replayRecent);
    }
  }

  private syncPractice(state: GameState): void {
    const host = document.getElementById('practice-host');
    if (!host) return;
    const p = state.practice;
    host.hidden = !p;
    if (!p) {
      if (host.childElementCount) host.replaceChildren();
      return;
    }
    this.logHost?.setAttribute('hidden', '');
    document.getElementById('decision-zone')?.setAttribute('hidden', '');
    renderPractice(this.engine, host, p);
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

  private clearTransientEffects(): void {
    this.clearModuleRevealTimers();
    if (this.hudRevealTimer) {
      clearTimeout(this.hudRevealTimer);
      this.hudRevealTimer = null;
    }
    if (this.blackoutTimer) {
      clearTimeout(this.blackoutTimer);
      this.blackoutTimer = null;
    }
    if (this.blackoutRevealTimer) {
      clearTimeout(this.blackoutRevealTimer);
      this.blackoutRevealTimer = null;
    }
    if (this.blackoutHoldTimer) {
      clearTimeout(this.blackoutHoldTimer);
      this.blackoutHoldTimer = null;
    }
    this.blackoutFreezing = false;
    this.blackoutSnapshot = null;
    this.mobileHud.setBlackoutFreeze(false);
    this.logRenderer?.resume();
    document.querySelectorAll('.blackout-curtain').forEach((el) => el.remove());
  }

  private scrollMobileReadingToBottom(smooth: boolean, onlyIfNearBottom = false): void {
    if (this.screen !== 'game') return;
    if (!window.matchMedia?.('(max-width: 767px)').matches) return;
    const el = document.querySelector<HTMLElement>('.center-inner');
    if (!el || el.hidden) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (onlyIfNearBottom && distance > 180) return;
    const top = el.scrollHeight;
    if (smooth && this.motionEnabled()) el.scrollTo({ top, behavior: 'smooth' });
    else el.scrollTop = top;
  }

  private refreshGameView(initial = false): void {
    if (this.screen !== 'game' || !this.logHost) return;
    const reg = this.engine.reg;
    const state = this.combatPlayback.getState();
    const node = this.engine.currentNode();
    const world = node.world;
    const wallet = document.getElementById('top-wallet');
    if (wallet) {
      wallet.hidden = !state.wallet?.revealed;
      const amount = state.wallet?.balance ?? 0;
      const before = wallet.dataset.balance;
      if (!wallet.hidden && before !== String(amount)) {
        wallet.innerHTML = `<span class="wallet-value">${amount.toLocaleString('zh-CN')}</span><span class="wallet-unit">${escapeHtml(reg.t('economy.unit'))}</span>`;
        wallet.setAttribute('aria-label', reg.t('economy.balance', { balance: amount.toLocaleString('zh-CN') }));
        if (before !== undefined && Number(before) !== amount && this.motionEnabled() && !initial) {
          const delta = document.createElement('span');
          delta.className = 'wallet-delta';
          delta.setAttribute('aria-hidden', 'true');
          delta.textContent = `${amount > Number(before) ? '+' : '−'}${Math.abs(amount - Number(before))}`;
          wallet.append(delta);
          const animation = delta.animate([{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(-8px)' }], { duration: 1100, easing: 'ease-out' });
          animation.onfinish = () => delta.remove();
        }
      }
      if (!wallet.hidden) wallet.dataset.balance = String(amount);
      else delete wallet.dataset.balance;
    }
    // 子区块渲染后再统一做模块显隐同步，避免空区块闪烁
    const topTime = document.getElementById('top-time');
    if (topTime) {
      topTime.innerHTML = `${iconMarkup({ name: 'clock', size: 13, className: 'env-icon' })}<span>${escapeHtml(reg.t('ui.hud.time', formatTime(state.time)))}</span>${renderCalendarTimeHtml(reg, state)}`;
      topTime.setAttribute('aria-label', [reg.t('ui.hud.time', formatTime(state.time)), topTime.querySelector('.calendar-date')?.textContent,
        topTime.querySelector('.top-festival')?.textContent, reg.t('festival.calendar.open')].filter(Boolean).join('，'));
      topTime.title = reg.t('festival.calendar.open');
    }

    const climate = document.getElementById('top-climate');
    if (climate) {
      const html = renderClimateTopbarHtml(reg, state);
      if (climate.innerHTML !== html) climate.innerHTML = html;
    }
    this.climateReminders.sync(state, initial);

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
            return `<span class="env-tag tone-${t.tone ?? 'neutral'}">${icon}${escapeHtml(reg.t(t.labelKey))}</span>`;
          })
          .join('');
      }
    }

    const st = document.getElementById('scene-title');
    if (st) st.textContent = world ? reg.t(world.locationKey) : reg.t(node.titleKey);
    const festivalScene = document.getElementById('festival-scene');
    if (festivalScene) {
      const html = this.combatPlayback.busy ? '' : renderFestivalSceneHtml(reg, state);
      if (festivalScene.innerHTML !== html) festivalScene.innerHTML = html;
      festivalScene.hidden = !html;
      if (html) festivalScene.setAttribute('aria-label', reg.t('festival.location_scene_label'));
    }

    this.renderCompactStats(state.stats, initial || this.statRefs.size === 0);
    const corruptionStat = this.statRefs.get('corruption')?.root;
    if (corruptionStat && (!this.blackoutFreezing || initial)) syncCorruptionStat(reg, state, corruptionStat);
    this.renderTraits(state.tags);
    if (!this.combatPlayback.busy) {
      this.renderEquipment();
      this.renderPack(state);
      this.renderWorldSide(initial);
    }
    this.renderBuffAndNoahExtra(state);
    if (!this.centerMap) {
      this.centerMap = new CenterMapPanel(this.engine, (choiceId) => {
        if (this.choicesAwaitingText || this.logRenderer?.isTyping()) return;
        if (this.currentViews.some((v) => v.enabled && v.choice.id === choiceId)) this.performChoice(choiceId);
      }, this.storyMapEffects);
    }
    const sceneKey = state.log[state.log.length - 1]?.key;
    this.centerMap.render(state.practice?.kind === 'survey' || (!state.combat && !state.practice && isPreviewSceneKey(sceneKey)));
    this.renderJourney();
    this.syncCombatPanel();
    this.syncPractice(state);
    for (const id of ['desktop-progression', 'mobile-progression']) {
      const host = document.getElementById(id);
      if (!host) continue;
      host.hidden = !state.player.flags.prologue_completed || Boolean(state.combat || state.practice);
      if (!host.hidden && !this.combatPlayback.busy) renderProgression(this.engine, host);
    }
    this.renderNpcSide(state);
    if (!this.combatPlayback.busy) this.syncCodexEntry();
    this.mobileHud.refresh(state, initial);
    this.syncHudLock(state, initial);

    // 地点选项随当前剧情状态重新计算。
    const nextViews = this.engine.choiceViews(node);
    const goods = this.linaGoodsRows(state);
    // 兑换和拆包不会触发 CHOICE_SELECTED，库存与限购状态也要参与选项刷新。
    const sig = `${node.id}:${node.guidanceKey ?? ''}:` + nextViews.map(v =>
      `${v.choice.id}:${v.enabled ? 1 : 0}:${v.lockReason ?? ''}:${v.choice.manaCost ?? ''}:${v.choice.effects.find(e => e.type === 'advanceTime')?.minutes ?? ''}`,
    ).join('|') + (goods.length ? JSON.stringify(goods) : '');
    if (this.choicesDirty || this.lastRenderedChoiceNode !== node.id || this.lastChoiceSig !== sig) {
      this.choicesDirty = false;
      this.choiceWarningEvents?.abort();
      this.choiceWarningEvents = undefined;
      this.lastRenderedChoiceNode = node.id;
      this.lastChoiceSig = sig;
      this.currentViews = nextViews;
      const typingNow = this.choicesAwaitingText || (this.logRenderer?.isTyping() ?? false);
      if ((state.combat && state.locationId !== 'dorm_hall' && state.locationId !== 'dorm_hub')) {
        this.choiceHost!.innerHTML = '';
        return;
      }
      if (typingNow && this.motionEnabled()) {
        this.choiceHost?.setAttribute('data-waiting', '1');
        this.choiceHost?.classList.remove('is-revealed');
        this.choiceHost?.classList.add('is-held');
      }
      this.renderChoices(goods, typingNow);
    }
  }

  /* ---------- 左栏：2×2 核心属性 + 3 列生存指标（残影条 + 浮标） ---------- */
  private createStatCard(def: StatDef, stats: Record<string, number>, survival: boolean): HTMLElement {
    const reg = this.engine.reg;
    const val = this.blackoutFreezing && this.blackoutSnapshot?.[def.id] !== undefined
      ? this.blackoutSnapshot[def.id]
      : stats[def.id] ?? def.initial;
    const row = document.createElement(!survival && def.id === 'corruption' ? 'button' : 'div');
    if (row instanceof HTMLButtonElement) row.type = 'button';
    row.className = survival ? 'survival-card' : 'stat-item';
    row.dataset.statId = def.id;
    const display = formatStatValue(def, val);
    if (survival) {
      row.title = reg.t(def.nameKey);
      row.setAttribute('role', 'group');
      row.setAttribute('aria-label', `${reg.t(def.nameKey)} ${display}`);
    }
    row.innerHTML = survival
      ? `
        <div class="survival-main-row">
          ${iconMarkup({ name: def.icon ?? 'leaf', size: 14, className: `survival-icon stat-icon tone-${def.tone}` })}
          <span class="survival-val"><span class="stat-num-text" data-val="${val}">${display}</span></span>
        </div>
        <div class="stat-bar survival-bar">
          <div class="stat-ghost" data-tone="${def.tone}"></div>
          <div class="stat-main" data-tone="${def.tone}"></div>
        </div>
        <div class="stat-float-slot"></div>
      `
      : `
        <div class="stat-main-row">${iconMarkup({ name: def.icon ?? 'circle', size: 13, className: `stat-icon tone-${def.tone}` })}<span class="stat-text-col"><span class="stat-name">${escapeHtml(reg.t(def.nameKey))}</span><span class="stat-val"><span class="stat-num-text" data-val="${val}">${display}</span><span class="stat-max">/${def.max}</span></span></span></div>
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
    const pct = statPercent(def, val);
    mainFill.style.width = `${pct}%`;
    ghostFill.style.width = `${pct}%`;

    if (!survival) {
      row.addEventListener('pointerenter', () => row.classList.add('show-tip'));
      row.addEventListener('pointerleave', () => row.classList.remove('show-tip'));
      if (def.id === 'corruption') {
        const status = document.createElement('span');
        status.className = 'corruption-stage';
        status.dataset.corruptionStatus = '';
        row.querySelector('.stat-name')?.append(status);
        const tooltip = row.querySelector<HTMLElement>('.stat-tooltip')!;
        tooltip.id = 'corruption-stat-detail';
        row.setAttribute('aria-describedby', tooltip.id);
        row.addEventListener('focus', () => row.classList.add('show-tip'));
        row.addEventListener('blur', () => row.classList.remove('show-tip', 'is-detail-open'));
        row.addEventListener('click', () => row.classList.toggle('is-detail-open'));
        row.addEventListener('keydown', event => {
          if (event instanceof KeyboardEvent && event.key === 'Escape') { row.classList.remove('show-tip', 'is-detail-open'); row.blur(); }
        });
      }
    }

    this.statRefs.set(def.id, { root: row, valText, mainFill, ghostFill, value: val, ghostTimer: null, numRaf: null });
    return row;
  }

  private renderCompactStats(stats: Record<string, number>, initial: boolean): void {
    const reg = this.engine.reg;
    const coreHost = document.getElementById('stat-list');
    const survivalHost = document.getElementById('survival-stats');
    if (!coreHost || !survivalHost) return;

    if (this.statRefs.size === 0) {
      coreHost.innerHTML = '';
      survivalHost.innerHTML = '';
      for (const def of reg.coreStats()) coreHost.appendChild(this.createStatCard(def, stats, false));
      for (const def of reg.survivalStats()) survivalHost.appendChild(this.createStatCard(def, stats, true));
      return;
    }

    for (const def of reg.orderedStats()) {
      const refs = this.statRefs.get(def.id);
      if (!refs) continue;
      const next = stats[def.id] ?? def.initial;
      // 黑幕遮挡期间冻结属性变化，等揭开时再按当前显示值平滑过渡过去
      if (this.blackoutFreezing && !initial) continue;
      if (next === refs.value) continue;
      this.applyStatChange(def, next, initial);
    }
  }

  private applyStatChange(def: StatDef, next: number, initial: boolean): void {
    const refs = this.statRefs.get(def.id);
    if (!refs) return;
    const prev = refs.value;
    const pct = statPercent(def, next);
    const prevPct = statPercent(def, prev);
    const delta = next - prev;
    const isHarm = (def.id === 'corruption' && delta > 0) || (def.polarity === 'positive' && delta < 0);

    this.cancelStatTimers(refs);
    refs.value = next;
    if (def.group === 'survival') refs.root.setAttribute('aria-label', `${this.engine.reg.t(def.nameKey)} ${formatStatValue(def, next)}`);

    if (!this.motionEnabled() || initial) {
      refs.mainFill.style.transition = 'none';
      refs.ghostFill.style.transition = 'none';
      refs.mainFill.style.width = `${pct}%`;
      refs.ghostFill.style.width = `${pct}%`;
      refs.valText.textContent = formatStatValue(def, next);
      refs.valText.dataset.val = String(next);
      return;
    }

    const parsedShown = Number(refs.valText.textContent);
    const shownVal = Number.isFinite(parsedShown) && refs.valText.textContent !== '' ? parsedShown : prev;
    const shownPct = statPercent(def, shownVal);

    // 主条先平滑移动到新位置，残影条停留片刻后再追随，形成清晰可读的衰减层次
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

    this.animateNumber(refs.valText, shownVal, next, (value) => formatStatValue(def, value));
    const deltaText = formatStatDelta(def, delta);
    if (deltaText !== '0') this.spawnDeltaFloat(refs.root, deltaText, def.tone, isHarm);
  }

  private cancelStatTimers(refs: StatRowRefs): void {
    if (refs.ghostTimer) {
      clearTimeout(refs.ghostTimer);
      refs.ghostTimer = null;
    }
    if (refs.numRaf !== null) {
      cancelAnimationFrame(refs.numRaf);
      refs.numRaf = null;
    }
    const rafId = Number(refs.valText.dataset.numRaf || '0');
    if (rafId) cancelAnimationFrame(rafId);
    delete refs.valText.dataset.numRaf;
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

  private spawnDeltaFloat(row: HTMLElement, deltaText: string, tone: ToneColor, isHarm: boolean): void {
    const slot = row.querySelector('.stat-float-slot') as HTMLElement;
    const el = document.createElement('span');
    const toneColor = isHarm ? 'cinnabar' : tone === 'safe' ? 'cinnabar-safe' : tone === 'arcane' ? 'indigo' : 'ink';
    el.className = `delta-pop tone-${toneColor}`;
    el.textContent = deltaText;
    slot.appendChild(el);
    const anim = el.animate(
      [
        { transform: 'translate3d(0, 4px, 0)', opacity: 0 },
        { transform: 'translate3d(0, -2px, 0)', opacity: 1, offset: 0.16 },
        { transform: 'translate3d(0, -8px, 0)', opacity: 1, offset: 0.55 },
        { transform: 'translate3d(0, -16px, 0)', opacity: 0 },
      ],
      { duration: STAT_FLOAT_MS, easing: EASE_STAT },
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

  private renderEquipment(): void {
    const host = document.getElementById('equipment-grid');
    if (!host) return;
    const html = renderEquipmentGridHtml(this.engine);
    if (host.dataset.sig === html) return;
    host.dataset.sig = html;
    host.innerHTML = html;
    const countEl = document.getElementById('equip-count');
    if (countEl) {
      const equipment = this.engine.store.getState().equipment ?? {};
      const used = EQUIP_SLOTS.filter((slot) => equipment[slot]).length;
      countEl.textContent = this.engine.reg.t('equipment.ui.wearing_count', { used, total: EQUIP_SLOTS.length });
    }
    const reg = this.engine.reg;
    host.querySelectorAll<HTMLElement>('.equip-slot[data-item-id]').forEach((el) => {
      const itemId = el.dataset.itemId;
      const slot = el.dataset.slot as keyof GameState['equipment'] | undefined;
      if (!itemId) return;
      const info = describeItemForTooltip(this.engine, itemId);
      const entry = slot ? this.engine.store.getState().equipment?.[slot] : undefined;
      const dur = entry ? `耐久 ${Math.round(entry.durability)}/${entry.maxDurability}` : '';
      const meta = [info.stats, dur].filter(Boolean).join(' · ');
      const tipHtml = this.buildPackTipHtml(info, info.desc, meta, reg.t('equipment.ui.unequip'));
      el.addEventListener('pointerenter', () => this.showPackTooltip(el, tipHtml));
      el.addEventListener('pointerleave', () => this.hidePackTooltip());
      el.addEventListener('focus', () => this.showPackTooltip(el, tipHtml));
      el.addEventListener('blur', () => this.hidePackTooltip());
    });
  }

  /* ---------- 左栏：当前穿戴 + 8 格随身背包（稀有度 1px 框 + 包拓展 + 虚化占位） ---------- */
  private renderPack(state: GameState): void {
    const reg = this.engine.reg;
    const host = document.getElementById('pack-list');
    const cap = document.getElementById('pack-capacity');
    const bagExt = document.getElementById('bag-extension');
    const questExt = document.getElementById('quest-items');
    if (!host) return;
    const sig = JSON.stringify({
      inv: state.inventory,
      bag: state.bagContents,
      quest: state.questItems,
      invStacks: state.inventoryStacks,
      bagStacks: state.bagStacks,
      eq: state.equipment,
      removed: state.player.flags.noah_permanently_removed ?? false,
      gone: state.player.flags.noah_permanently_gone ?? false,
    });
    if (host.dataset.sig === sig) {
      this.renderBagExtension(bagExt);
      this.renderQuestItems(questExt);
      return;
    }
    host.dataset.sig = sig;
    this.hidePackTooltip();
    host.innerHTML = '';
    if (cap) cap.textContent = reg.t('ui.hud.pack_slots', { used: mainPackUsedSlots(state), total: PACK_SLOTS });

    const slots = getMainPackSlots(state);
    for (const desc of slots) {
      if (desc.kind === 'empty') {
        const empty = document.createElement('div');
        empty.className = 'pack-slot is-empty';
        empty.setAttribute('aria-hidden', 'true');
        host.appendChild(empty);
        continue;
      }
      if (desc.kind === 'ghost') {
        const itemId = desc.itemId!;
        const rarity = itemRarityOf(this.engine, state, itemId);
        const ghost = document.createElement('div');
        ghost.className = 'pack-slot is-ghost';
        ghost.dataset.rarity = rarity;
        ghost.innerHTML = `<div class="pack-slot-top"><span class="pack-slot-name">${escapeHtml(describeItemForTooltip(this.engine, itemId).name)}</span></div><div class="pack-slot-bottom"><span class="pack-ghost-badge">${escapeHtml(reg.t('equipment.ui.bag_occupied_badge'))}</span><span class="pack-slot-count">×${desc.count ?? 1}</span></div>`;
        host.appendChild(ghost);
        continue;
      }
      if (desc.kind === 'bag') {
        const rarity = itemRarityOf(this.engine, state, NOAH_BAG_ITEM_ID);
        const info = describeItemForTooltip(this.engine, NOAH_BAG_ITEM_ID);
        const bag = document.createElement('div');
        bag.className = 'pack-slot is-bag';
        bag.dataset.rarity = rarity;
        bag.dataset.itemId = NOAH_BAG_ITEM_ID;
        bag.tabIndex = 0;
        bag.innerHTML = `<div class="pack-slot-top"><span class="pack-slot-name">${escapeHtml(info.name)}</span></div><div class="pack-slot-bottom"><span class="pack-bag-hint">${escapeHtml(reg.t('equipment.ui.bag_unequipped_hint', { count: desc.innerCount ?? 0 }))}</span><button type="button" class="pack-bag-equip-btn" data-equip-item="${NOAH_BAG_ITEM_ID}">${escapeHtml(reg.t('equipment.ui.equip'))}</button></div>`;
        const tipHtml = this.buildPackTipHtml(info, info.desc, info.stats, reg.t('equipment.ui.equip'));
        bag.addEventListener('pointerenter', () => this.showPackTooltip(bag, tipHtml));
        bag.addEventListener('pointerleave', () => this.hidePackTooltip());
        host.appendChild(bag);
        continue;
      }
      const itemId = desc.itemId!;
      const count = desc.count ?? 1;
      const item = reg.items.tryGet(itemId);
      const info = describeItemForTooltip(this.engine, itemId);
      const rarity = info.rarity;
      const isEquipment = item?.category === 'equipment';
      const usable = !isEquipment && ((!!item?.useEffects && item.useEffects.length > 0) || !!item?.inspectAction);
      const inspectable = !!item?.inspectAction;
      const hint = isEquipment
        ? info.stats || reg.t('equipment.ui.equip')
        : usable
          ? reg.t('ui.hud.item_use_hint')
          : reg.t('ui.hud.item_passive_hint');
      const tipHtml = this.buildPackTipHtml(info, info.desc, info.weight, hint);

      const el = document.createElement(usable || inspectable || isEquipment ? 'button' : 'div') as HTMLElement;
      if (el instanceof HTMLButtonElement) el.type = 'button';
      el.className = 'pack-slot' + (usable || inspectable || isEquipment ? ' is-usable' : '') + (inspectable ? ' is-inspectable' : '') + (isEquipment ? ' is-equip' : '');
      el.dataset.itemId = itemId;
      el.dataset.rarity = rarity;
      if (desc.stackIndex !== undefined) el.dataset.stackIndex = String(desc.stackIndex);
      el.dataset.slotTone = item?.slotTone ?? 'neutral';
      el.dataset.kind = item?.kindKey ? item.kindKey.split('.').pop() ?? '' : '';
      if (isEquipment) el.dataset.equipItem = itemId;
      if (!(usable || inspectable || isEquipment)) el.tabIndex = 0;
      el.innerHTML = `
        <span class="pack-slot-top"><span class="pack-slot-name">${escapeHtml(info.name)}</span></span>
        <span class="pack-slot-bottom"><span class="pack-slot-count">×${count}</span></span>
      `;
      el.addEventListener('pointerenter', () => this.showPackTooltip(el, tipHtml));
      el.addEventListener('pointerleave', () => this.hidePackTooltip());
      el.addEventListener('focus', () => this.showPackTooltip(el, tipHtml));
      el.addEventListener('blur', () => this.hidePackTooltip());
      if (!isEquipment) {
        if (usable) {
          el.addEventListener('click', () => {
            if (this.combatPlayback.busy) return;
            this.hidePackTooltip();
            this.engine.dispatch({ type: 'USE_ITEM', itemId });
          });
        } else if (inspectable) {
          el.addEventListener('click', () => {
            this.hidePackTooltip();
            this.engine.dispatch({ type: 'INSPECT_ITEM', itemId });
          });
        }
      }
      host.appendChild(el);
    }
    this.renderBagExtension(bagExt);
    this.renderQuestItems(questExt);
  }

  private renderQuestItems(questExt: HTMLElement | null): void {
    if (!questExt) return;
    const html = renderQuestItemsSectionHtml(this.engine);
    if (!html) {
      questExt.hidden = true;
      questExt.dataset.sig = '';
      questExt.innerHTML = '';
      return;
    }
    questExt.hidden = false;
    if (questExt.dataset.sig !== html) {
      questExt.dataset.sig = html;
      questExt.innerHTML = html;
    }
  }

  private renderBagExtension(bagExt: HTMLElement | null): void {
    if (!bagExt) return;
    const html = renderBagExtensionHtml(this.engine);
    if (!html) {
      bagExt.hidden = true;
      bagExt.dataset.sig = '';
      bagExt.innerHTML = '';
      return;
    }
    bagExt.hidden = false;
    if (bagExt.dataset.sig !== html) {
      bagExt.dataset.sig = html;
      bagExt.innerHTML = html;
    }
  }

  private buildPackTipHtml(
    info: ReturnType<typeof describeItemForTooltip>,
    desc: string,
    meta: string,
    hint: string,
  ): string {
    const effectsHtml =
      info.useEffects.length > 0
        ? `<div class="pack-tip-effects">${info.useEffects
            .map((e) => `<span class="pack-tip-eff is-${e.polarity}">${escapeHtml(e.text)}</span>`)
            .join('')}</div>`
        : '';
    return `
      <div class="pack-tip-head">
        <span class="pack-tip-name">${escapeHtml(info.name)}</span>
        ${info.kind ? `<span class="pack-tip-kind">${escapeHtml(info.kind)}</span>` : ''}
      </div>
      ${desc ? `<p class="pack-tip-desc">${renderInlineRichHtml(this.engine.reg, desc, false)}</p>` : ''}
      ${effectsHtml}
      <div class="pack-tip-meta"><span>${escapeHtml(meta)}</span><span>${escapeHtml(hint)}</span></div>
    `;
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
  private renderWorldSide(initial = false): void {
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
      const sec = document.getElementById('objective-section');
      const objHtml = renderObjectivesHtml(reg, state, w?.objectives ?? []);
      const questPanel = usesQuestPanel(reg, state);
      const activeCount = reconcileObjectiveList(
        objHost,
        objHtml,
        questPanel,
        state,
        !initial,
        this.motionEnabled(),
        () => {
          if (objHost.children.length === 0 && sec) sec.hidden = true;
          this.mobileHud.syncObjectiveSectionVisibility();
        },
      );
      if (sec && activeCount === 0 && objHost.children.length === 0 && !sec.classList.contains('hud-mod-objective')) {
        sec.hidden = true;
      }

      // 纯文本目标切换时给一次轻柔淡入（任务卡片或退场动画进行中不做全列表文字闪切）
      if (
        activeCount > 0 &&
        !objHost.querySelector('.is-completing') &&
        objHost.dataset.prevHtml !== objHtml &&
        sec &&
        !sec.hidden &&
        !sec.classList.contains('hud-mod-objective') &&
        !questPanel &&
        this.motionEnabled() &&
        this.hudInitialized
      ) {
        objHost.classList.remove('objective-swap');
        void objHost.offsetWidth;
        objHost.classList.add('objective-swap');
        const timerKey = 'objective-swap';
        const prevT = this.moduleRevealTimers.get(timerKey);
        if (prevT) clearTimeout(prevT);
        this.moduleRevealTimers.set(timerKey, setTimeout(() => {
          this.moduleRevealTimers.delete(timerKey);
          objHost.classList.remove('objective-swap');
        }, 520));
      }
      objHost.dataset.prevHtml = objHtml;
    }

    const exitHost = document.getElementById('world-exits');
    if (!exitHost) return;
    const exitHtml = renderLocationDirectoryHtml(this.engine, state);
    if (exitHost.dataset.sig === exitHtml) return;
    exitHost.dataset.sig = exitHtml;
    exitHost.innerHTML = exitHtml;
    bindLocationDirectory(exitHost, this.engine);
  }

  private renderBuffAndNoahExtra(state: GameState): void {
    // Buff 标签行：生存模块解锁且已离开序章教学后展示（宿舍/大厅等位置均有意义）
    const buffHost = document.getElementById('buff-bar');
    if (buffHost) {
      const html = state.unlockedHud.survival ? renderBuffBarHtml(this.engine, state) : '';
      buffHost.hidden = !html;
      if (buffHost.dataset.sig !== html) {
        const scrollLeft = buffHost.scrollLeft;
        buffHost.innerHTML = html;
        buffHost.scrollLeft = scrollLeft;
        buffHost.dataset.sig = html;
      }
    }
    // 诺亚污染条：昏迷时展示在态度栏底部
    const ncHost = document.getElementById('noah-corruption-slot');
    if (ncHost) {
      const html = state.npcs.noah?.status === 'coma' ? renderNoahCorruptionBarHtml(this.engine, state) : '';
      if (ncHost.innerHTML !== html) ncHost.innerHTML = html;
    }
  }

  private syncCombatPanel(): void {
    const dock = document.getElementById('decision-zone');
    if (!dock) return;
    const st = this.combatPlayback.getState();
    if (st.combat) {
      if (!this.combatPanel) this.combatPanel = new CombatPanel(this.engine, this.combatPlayback);
      this.combatPanel.mount(dock);
      this.combatPanel.render();
      dock.hidden = true;
      this.logHost?.toggleAttribute('hidden', !this.timedStoryVisible);
    } else {
      if (this.combatPanel) {
        this.combatPanel.unmount();
        this.combatPanel = null;
      }
      {
        dock.hidden = false;
        document.getElementById('log-box')?.removeAttribute('hidden');
      }
    }
  }

  private renderNpcSide(state: GameState): void {
    const reg = this.engine.reg;
    const section = document.getElementById('npc-section');
    const host = document.getElementById('npc-list');
    if (!section || !host) return;
    const html = state.unlockedHud.npc ? renderNpcRowsHtml(reg, state) : '';
    section.hidden = html.length === 0;
    if (host.dataset.sig === html) return;
    host.dataset.sig = html;
    host.innerHTML = html;
  }

  /* ---------- 中栏底部：单列全宽选项区（右侧代价标签 10px 间距） ---------- */
  private linaGoodsRows(state: GameState): LinaGoodsRow[] {
    if (state.locationId !== 'dorm_hall' || state.player.flags.lina_goods_open !== true || state.combat) return [];
    const reg = this.engine.reg;
    const rows = getLinaBarterOffers(this.engine).map<LinaGoodsRow>((offer) => {
      const soldOut = offer.limitFlag && state.player.flags[offer.limitFlag] === true;
      return {
        kind: 'trade',
        tradeId: offer.id,
        label: reg.t('npc.hall.lina.trade_label', {
          cost: `${reg.t(reg.items.get(offer.costItem).nameKey)} ×${offer.costCount}`,
          gain: `${reg.t(reg.items.get(offer.gainItem).nameKey)} ×${offer.gainCount}`,
        }),
        meta: soldOut ? reg.t('equipment.ui.barter_sold_out') : `${state.inventory[offer.costItem] ?? 0}/${offer.costCount}`,
        enabled: canExchangeLinaOffer(this.engine, offer),
      };
    });
    const count = state.inventory.parcel_old ?? 0;
    if (count > 0) {
      rows.push({
        kind: 'parcel',
        label: reg.t('equipment.ui.barter_parcel_open'),
        meta: reg.t('equipment.ui.barter_parcel_have', { count }),
        enabled: true,
      });
    }
    return rows;
  }

  private createChoiceRow(
    index: number, label: string, enabled: boolean,
    parts: { npcTagsHtml?: string; tagsHtml?: string; advancesStory?: boolean },
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'choice-row';
    btn.disabled = !enabled;
    btn.title = label;
    btn.style.setProperty('--opt-delay', `${index * 45}ms`);
    btn.innerHTML = `
      <span class="choice-sweep" aria-hidden="true"></span>
      <span class="choice-main">
        ${parts.npcTagsHtml ?? ''}
        <span class="choice-label">${escapeHtml(label)}</span>
      </span>
      ${parts.tagsHtml ? `<span class="choice-tags">${parts.tagsHtml}</span>` : ''}
      ${parts.advancesStory ? `<span class="choice-next" aria-hidden="true">${CHOICE_NEXT_SHARDS_SVG}</span>` : ''}
    `;
    return btn;
  }

  private renderChoices(goods: LinaGoodsRow[], typingNow = false): void {
    if (!this.choiceHost) return;
    const reg = this.engine.reg;
    const node = this.engine.currentNode();
    const active = document.activeElement;
    const previous = goods.length && active instanceof HTMLButtonElement && this.choiceHost.contains(active) ? active.dataset : null;
    let refocus: HTMLButtonElement | undefined;
    if (goods.length && !typingNow) this.choiceHost.classList.remove('is-revealed');
    this.choiceHost.innerHTML = '';

    if (node.naming) this.renderNamingRow(node.naming);

    if (!node.naming && node.choices.length === 0 && node.guidanceKey) {
      const tip = document.createElement('div');
      tip.className = 'map-guide-hint';
      const isMobile = window.matchMedia?.('(max-width: 767px)').matches ?? false;
      const key = isMobile ? (node.guidanceMobileKey ?? node.guidanceKey) : node.guidanceKey;
      tip.textContent = reg.t(key);
      this.choiceHost.appendChild(tip);
    }

    for (const [idx, row] of goods.entries()) {
      const btn = this.createChoiceRow(idx, row.label, row.enabled, {
        tagsHtml: `<span class="choice-meta meta-neutral">${escapeHtml(row.meta)}</span>`,
      });
      if (row.kind === 'trade') {
        btn.dataset.linaTrade = row.tradeId;
        btn.addEventListener('click', () => this.engine.dispatch({ type: 'BARTER_ITEM', tradeId: row.tradeId }));
        if (previous?.linaTrade === row.tradeId) refocus = btn;
      } else {
        btn.dataset.linaParcel = '1';
        btn.addEventListener('click', () => openOldParcel(this.engine));
        if (previous?.linaParcel) refocus = btn;
      }
      this.choiceHost.appendChild(btn);
    }

    this.currentViews.forEach((view, idx) => {
      const preview = view.choice.manaCost === undefined ? view.choice.effects : view.choice.effects.slice(1);
      const badges: BadgeView[] = [
        ...(view.choice.hideEffectBadges ? [] : deriveEffectBadges(preview, reg)),
        ...(view.choice.badges ?? []),
      ];
      if (view.choice.manaCost !== undefined) badges.push({ text: reg.t('campus.mp', { mana: view.choice.manaCost }), tone: 'arcane' });
      const seen = new Set<string>();
      const allBadges: Array<{ text: string; tone: ToneColor }> = [];
      for (const b of badges) {
        if (seen.has(b.text)) continue;
        seen.add(b.text);
        allBadges.push({ text: b.text, tone: b.tone });
      }
      const badgeHtml = allBadges.map((b) => `<span class="choice-meta meta-${b.tone}">${escapeHtml(b.text)}</span>`).join('');
      const npcIds: string[] = [];
      for (const id of [view.choice.npcId, ...(view.choice.npcIds ?? [])]) {
        if (id && !npcIds.includes(id)) npcIds.push(id);
      }
      const npcTagsHtml = npcIds
        .map((id) => {
          const npc = reg.npcs.tryGet(id);
          if (!npc) return '';
          return `<span class="choice-npc" data-npc-id="${escapeHtml(id)}">${escapeHtml(npc.name)}</span>`;
        })
        .join('');
      const tagsHtml = view.lockReason
        ? `<span class="choice-meta lock-tag">${escapeHtml(reg.t('ui.hud.locked_prefix'))}${escapeHtml(view.lockReason)}</span>`
        : badgeHtml && `<span class="tags-desktop">${badgeHtml}</span><span class="tags-mobile">${badgeHtml}</span>`;

      const btn = this.createChoiceRow(goods.length + idx, reg.t(view.choice.labelKey), view.enabled, {
        npcTagsHtml,
        tagsHtml,
        advancesStory: view.choice.advancesStory,
      });
      btn.dataset.choiceId = view.choice.id;
      btn.addEventListener('click', () => this.performChoice(view.choice.id, btn));
      this.choiceHost!.appendChild(btn);
      if (view.choice.warningKey) {
        this.choiceWarningEvents ??= new AbortController();
        bindChoiceWarning(btn, reg.t(view.choice.warningKey), this.choiceWarningEvents.signal, view.choice.warningInline);
      }
    });

    if (!typingNow || !this.motionEnabled()) this.releaseChoicesWithStagger();
    refocus?.focus({ preventScroll: true });
  }

  private renderNamingRow(naming: NodeNaming): void {
    if (!this.choiceHost) return;
    const reg = this.engine.reg;
    const maxLength = Math.min(naming.maxLength ?? PLAYER_NAME_MAX_LENGTH, PLAYER_NAME_MAX_LENGTH);
    const row = document.createElement('div');
    row.className = 'naming-row';
    row.innerHTML = `
      <input type="text" class="naming-input" maxlength="${maxLength}" placeholder="${escapeHtml(reg.t(naming.placeholderKey))}" aria-label="${escapeHtml(reg.t(naming.placeholderKey))}" autocomplete="off" autocapitalize="off" spellcheck="false">
      <button type="button" class="naming-confirm">${escapeHtml(reg.t(naming.confirmKey))}</button>
    `;
    const input = row.querySelector<HTMLInputElement>('.naming-input')!;
    const btn = row.querySelector<HTMLButtonElement>('.naming-confirm')!;
    let submitting = false;

    const submit = () => {
      if (submitting) return;
      const raw = input.value.trim();
      const value = raw.length > 0 ? raw.slice(0, maxLength) : '';
      submitting = true;
      input.disabled = true;
      btn.disabled = true;
      const ok = this.engine.dispatch({ type: 'SUBMIT_NAME', name: value }) as boolean;
      if (!ok) {
        submitting = false;
        input.disabled = false;
        btn.disabled = false;
      }
    };

    btn.addEventListener('click', submit);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        submit();
      }
    });
    this.choiceHost.appendChild(row);
  }

  private holdChoicesUntilTextSettled(): void {
    this.choicesAwaitingText = true;
    if (!this.choiceHost) return;
    this.choiceHost.dataset.waiting = '1';
    this.choiceHost.classList.remove('is-revealed');
    // 开启减弱动效时不把选项隐藏到 0（CSS 中 motion=off 本就常显）
    if (this.motionEnabled()) this.choiceHost.classList.add('is-held');
    else this.choiceHost.classList.remove('is-held');
    this.clearChoiceRevealTimer();
  }

  private releaseChoicesWithStagger(): void {
    this.choicesAwaitingText = false;
    if (!this.choiceHost) return;
    delete this.choiceHost.dataset.waiting;
    this.clearChoiceRevealTimer();
    const wasHeld = this.choiceHost.classList.contains('is-held');
    this.choiceHost.classList.remove('is-held');
    if (!wasHeld) return;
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
    const view = this.currentViews.find((v) => v.choice.id === choiceId);
    if (!view?.enabled || this.modalOverlay || this.combatPlayback.busy) return;
    if (this.choiceAction.busy && this.actionButton?.dataset.choiceId === choiceId) {
      this.choiceAction.complete();
      return;
    }
    this.choiceAction.cancel();
    const openPanel = view?.choice.openPanel;
    if (openPanel) {
      if (view?.enabled) {
        this.clearChoiceRevealTimer();
        this.choicesAwaitingText = false;
        this.choiceHost?.classList.remove('is-revealed');
        this.engine.dispatch({ type: 'CHOOSE', choiceId });
      }
      if (openPanel === 'storage') openStorageModal(this, this.engine, () => this.closeModal());
      else if (openPanel === 'shop') openShopModal(this, this.engine);
      else if (openPanel === 'gift') openGiftModal(this, this.engine);
      else if (openPanel === 'bulletin') openBulletinModal(this, this.engine);
      return;
    }
    const state = this.engine.store.getState();
    const minutes = this.engine.getChoiceEffects(view.choice).reduce((sum, e) => sum + (e.type === 'advanceTime' ? e.minutes : 0), 0);
    const button = sourceBtn ?? this.choiceHost?.querySelector<HTMLElement>(`[data-choice-id="${choiceId}"]`);
    if (minutes > 0 && state.player.flags.prologue_completed && button) {
      const { runId, locationId, time } = state;
      const duration = Math.min(2000, 650 + minutes * 25);
      const fill = document.createElement('span');
      fill.className = 'choice-action-fill';
      fill.setAttribute('aria-hidden', 'true');
      const hint = document.createElement('span');
      hint.className = 'choice-action-hint';
      hint.textContent = '进行中 · 再次点击完成 · Esc取消';
      this.actionButton = button;
      button.classList.add('is-working');
      button.setAttribute('aria-busy', 'true');
      button.style.setProperty('--action-duration', `${duration}ms`);
      button.append(fill, hint);
      this.choiceAction.start(duration, {
        isCurrent: () => {
          const current = this.engine.store.getState();
          return button.isConnected && this.screen === 'game' && !this.modalOverlay && current.runId === runId &&
            current.locationId === locationId && current.time === time && this.engine.choiceViews().some(v => v.choice.id === choiceId && v.enabled);
        },
        cleanup: () => {
          fill.remove(); hint.remove(); button.classList.remove('is-working'); button.removeAttribute('aria-busy'); this.actionButton = null;
        },
        commit: () => this.commitChoice(choiceId, button),
      });
      return;
    }
    this.commitChoice(choiceId, button);
  }

  private commitChoice(choiceId: string, sourceBtn?: HTMLElement | null): void {
    this.clearChoiceRevealTimer();
    this.choicesAwaitingText = false;
    this.choiceHost?.classList.remove('is-revealed');
    if (sourceBtn && this.motionEnabled()) sourceBtn.classList.add('is-committed');
    this.engine.dispatch({ type: 'CHOOSE', choiceId, waitForText: Boolean(this.logRenderer) });
  }

  /* ---------- 打击反馈（属性条短促脉冲，无边缘红条） ---------- */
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

  private stageFlashAnims: Animation[] = [];

  private playStageFlash(tone: ToneColor): void {
    if (!this.motionEnabled()) return;
    // 连续触发时先取消旧闪烁，避免多条短动画叠加互相抵消导致看不清
    for (const a of this.stageFlashAnims) a.cancel();
    this.stageFlashAnims = [];



    const flashTargets = document.querySelectorAll(
      tone === 'danger'
        ? '.stat-item[data-stat-id="corruption"] .stat-main, .stat-item[data-stat-id="hp"] .stat-main'
        : '.stat-item .stat-main',
    );
    flashTargets.forEach((targetRow) => {
      this.stageFlashAnims.push(
        targetRow.animate([{ opacity: 1 }, { opacity: 0.25, offset: 0.3 }, { opacity: 1 }], {
          duration: 1200,
          easing: 'ease-in-out',
        }),
      );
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

  /* ---------- 模块级渐进 HUD 显隐 / 新解锁动效 / 黑屏转场 ---------- */
  private clearModuleRevealTimers(): void {
    for (const t of this.moduleRevealTimers.values()) clearTimeout(t);
    this.moduleRevealTimers.clear();
  }

  /** 计算当前是否有任意一个模块已解锁 */
  private anyHudUnlocked(state: GameState): boolean {
    return HUD_MODULES.some((m) => state.unlockedHud[m]);
  }

  private syncHudLock(state: GameState, initial = false): void {
    const shell = document.getElementById('game-shell');
    if (!shell) return;

    const anyUnlocked = this.anyHudUnlocked(state);
    // 只有顶部菜单 + 叙事区时（无任何模块解锁），维持 680px 居中的纯沉浸叙事；顶栏靠 CSS 悬浮露出右上角菜单
    shell.classList.toggle('is-hud-locked', !anyUnlocked);

    // 收集本次新解锁的模块（仅在非 initial 渲染时播放入场动效）
    const newlyUnlocked: HudModule[] = [];
    for (const m of HUD_MODULES) {
      const now = !!state.unlockedHud[m];
      const prev = this.lastUnlockedHud[m] ?? false;
      if (now && !prev && this.hudInitialized && !initial) newlyUnlocked.push(m);
      this.lastUnlockedHud[m] = now;
    }

    // PC 模块显隐映射
    this.setModuleVisible('vitals', state.unlockedHud.vitals, newlyUnlocked.includes('vitals'));
    this.setModuleVisible('survival', state.unlockedHud.survival, newlyUnlocked.includes('survival'));
    this.setModuleVisible('inventory', state.unlockedHud.inventory, newlyUnlocked.includes('inventory'), ['equipment-section', 'pack-section']);
    const hasObjItems = (document.getElementById('world-objectives')?.children.length ?? 0) > 0;
    this.setModuleVisible('objective', state.unlockedHud.objective && hasObjItems, newlyUnlocked.includes('objective'));
    this.setModuleVisible('environment', state.unlockedHud.environment, newlyUnlocked.includes('environment'), ['top-env', 'intel-section']);
    this.setModuleVisible('environment', isClimateHudVisible(state), newlyUnlocked.includes('environment'), ['top-climate']);
    this.setModuleVisible('npc', state.unlockedHud.npc && !!document.querySelector('#npc-list')?.innerHTML, newlyUnlocked.includes('npc'));
    this.setModuleVisible('map', state.unlockedHud.map, newlyUnlocked.includes('map'));
    this.setModuleVisible('time', state.unlockedHud.time, newlyUnlocked.includes('time'), ['top-time']);

    const leftHasVisible = Array.from(document.querySelectorAll<HTMLElement>('#left-rail .col-section')).some(
      (sec) => !sec.hidden && sec.id !== 'traits-section',
    ) || (!document.getElementById('traits-section')?.hidden);
    const rightHasVisible = Array.from(document.querySelectorAll<HTMLElement>('#right-rail .col-section')).some((sec) => !sec.hidden);
    // 三栏轨道恒定（含沉浸期），侧栏显隐只影响内部模块；不增删 grid 轨道以免中栏位移
    void leftHasVisible;
    void rightHasVisible;
    const columns = shell.querySelector<HTMLElement>('.game-columns');
    if (columns) {
      // 右栏首次有内容入场时，仅在自身固定轨道内做柔和淡入
      if (rightHasVisible && !this.lastRightColVisible && this.hudInitialized) {
        columns.classList.add('rail-reveal-right');
        const prev = this.railRevealTimer;
        if (prev) clearTimeout(prev);
        this.railRevealTimer = setTimeout(() => {
          this.railRevealTimer = null;
          columns.classList.remove('rail-reveal-right');
        }, 520);
      }
      this.lastRightColVisible = rightHasVisible;
    }

    this.hudInitialized = true;
    void newlyUnlocked;
  }

  private setModuleVisible(
    module: HudModule,
    unlocked: boolean,
    animate: boolean,
    explicitIds?: string[],
  ): void {
    const shell = document.getElementById('game-shell');
    if (!shell) return;

    if (module === 'npc' && unlocked) {
      const hasRows = (document.getElementById('npc-list')?.children.length ?? 0) > 0;
      if (!hasRows) unlocked = false;
    }

    if (module === 'map' && unlocked) {
      const mapReplacesExits =
        Boolean(this.centerMap?.isVisible());
      if (mapReplacesExits) unlocked = false;
    }

    const targets: HTMLElement[] = [];
    if (explicitIds) {
      for (const id of explicitIds) {
        const el = document.getElementById(id);
        if (el) targets.push(el);
      }
    } else {
      const el = shell.querySelector<HTMLElement>(`[data-hud-module="${module}"]`);
      if (el) targets.push(el);
    }

    for (const el of targets) {
      if (unlocked) {
        const wasHidden = el.hidden;
        el.hidden = false;
        if ((animate || (wasHidden && this.hudInitialized)) && this.motionEnabled()) {
          this.playModuleReveal(el, module);
        }
      } else {
        el.hidden = true;
        el.classList.remove('hud-mod-enter', 'hud-mod-glow', 'hud-mod-reveal-right', 'hud-mod-reveal-left', 'hud-mod-reveal-top', 'hud-mod-objective');
      }
    }
  }

  private playModuleReveal(el: HTMLElement, module: string): void {
    // 模块所属侧（左/右/顶部）决定滑入方向，玩家能直观看到它从对应侧滑入
    const topEnvironment = el.id === 'top-env' || el.id === 'top-climate';
    const side = module === 'objective' || module === 'npc' || module === 'map' || module === 'environment' && !topEnvironment
      ? 'right'
      : module === 'time' || module === 'environment' && topEnvironment
        ? 'top'
        : el.closest('.left-col') || module === 'survival' || module === 'inventory' || module === 'vitals'
          ? 'left'
          : 'top';

    el.classList.remove('hud-mod-enter', 'hud-mod-glow', 'hud-mod-reveal-right', 'hud-mod-reveal-left', 'hud-mod-reveal-top', 'hud-mod-objective');
    void el.offsetWidth;
    el.classList.add('hud-mod-enter', `hud-mod-reveal-${side}`);
    // 新解锁模块仅播放柔和滑入与内部卡片错峰淡入，绝不绘制外边框提示
    if (module === 'objective') {
      el.classList.add('hud-mod-objective');
      // 若目标卡片已在 hidden=false 前渲染好，直接由内层 CSS 编排动画接管
    }
    const key = `${module}:${el.id || Math.random()}`;
    const prevTimer = this.moduleRevealTimers.get(key);
    if (prevTimer) clearTimeout(prevTimer);
    this.moduleRevealTimers.set(
      key,
      setTimeout(() => {
        this.moduleRevealTimers.delete(key);
        el.classList.remove('hud-mod-enter', 'hud-mod-glow', 'hud-mod-reveal-right', 'hud-mod-reveal-left', 'hud-mod-reveal-top', 'hud-mod-objective');
      }, 1900),
    );
  }

  private playBlackout(duration = 2400): void {
    if (this.screen !== 'game') return;
    this.clearTransientEffects();
    const curtain = document.createElement('div');
    curtain.className = 'blackout-curtain';
    document.body.appendChild(curtain);

    const motion = this.motionEnabled();
    if (!motion) {
      // 减弱动效模式：短暂遮罩后直接揭开，不拖长等待、不冻结状态
      curtain.style.opacity = '1';
      this.blackoutTimer = setTimeout(() => {
        this.blackoutTimer = null;
        curtain.remove();
      }, Math.min(500, duration));
      return;
    }

    const total = Math.max(240, duration);
    // 与 @keyframes blackout-curtain 的 24% / 66% 对齐：渐暗 24% + 全黑保持 42% + 揭开 34%
    const revealAt = total * 0.66;
    this.blackoutFreezing = true;
    this.blackoutSnapshot = { ...this.engine.store.getState().stats };
    this.mobileHud.setBlackoutFreeze(true);
    this.logRenderer?.pause();

    const finish = () => {
      this.blackoutTimer = null;
      if (this.blackoutRevealTimer) {
        clearTimeout(this.blackoutRevealTimer);
        this.blackoutRevealTimer = null;
      }
      this.blackoutFreezing = false;
      this.blackoutSnapshot = null;
      this.mobileHud.setBlackoutFreeze(false);
      this.renderCompactStats(this.engine.store.getState().stats, false);
      this.logRenderer?.resume();
      curtain.remove();
    };

    curtain.style.animationDuration = `${total}ms`;
    curtain.classList.add('is-playing');
    this.blackoutRevealTimer = setTimeout(() => {
      this.blackoutRevealTimer = null;
      // 在黑幕开始拉开的瞬间结算属性变化（950ms 主条 + 数字滚动 + 浮标），玩家能完整看清数值变化过程
      this.blackoutFreezing = false;
      this.renderCompactStats(this.engine.store.getState().stats, false);
      this.logRenderer?.resume();
    }, revealAt);
    this.blackoutTimer = setTimeout(finish, total + 30);
  }

  /* ---------- 快捷键 ---------- */
  private handleKeydown(e: KeyboardEvent): void {
    if (this.cgDirector.isOpen) return;
    const target = e.target as HTMLElement | null;
    const typingField = target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT');
    if (typingField) return;
    if ((e.key === 'Enter' || e.key === ' ') && target?.closest('button[data-climate-detail]')) return;

    if (e.key === 'Escape' && this.choiceAction.busy) {
      e.preventDefault();
      this.choiceAction.cancel();
      return;
    }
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
    if (this.combatPlayback.busy && (/^[1-9]$/.test(e.key) || e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault();
      return;
    }

    const gs = this.engine.store.getState();
    if (gs.practice || target?.closest('.rpg-progress, .rpg-loadout, #btn-m-strip-toggle')) return;
    if (gs.locationId === 'dorm_hall' && gs.player.flags.lina_goods_open === true) {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.engine.dispatch({ type: 'CHOOSE', choiceId: 'lina_goods_close' });
      }
      return;
    }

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
        if (this.logRenderer?.isTyping() || this.choicesAwaitingText) {
          // 打字进行中按数字键：只补全当前文本并揭示选项，不直接误触发剧情选择
          this.logRenderer?.completeAll();
          return;
        }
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
    this.choiceAction.cancel();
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
    this.journeyView.dispose();
    this.renderJourney();
    if (this.motionEnabled()) {
      modal.animate(
        [{ transform: 'translate3d(0, 16px, 0)', opacity: 0 }, { transform: 'translate3d(0, 0, 0)', opacity: 1 }],
        { duration: 180, easing: EASE_IMPACT },
      );
    }
    build(modal, () => this.closeModal());
  }

  openCodex(entryId?: string): void {
    this.entityDetail?.close();
    // 打开图鉴即清除浮层提示（玩家已在查看图鉴，无需在面板上方继续飘提示）
    this.codexToast?.clear();
    openCodexModal(this, this.engine, this.engine.reg, entryId, () => {
      this.closeModal();
      this.syncCodexEntry();
    });
  }

  /** 同步 PC / 移动端图鉴入口：解锁 >=1 条才显示，未读数使用等宽数字（暖沙金） */
  private syncCodexEntry(): void {
    const state = this.engine.store.getState();
    const total = Object.keys(state.codex?.entries ?? {}).length;
    const unread = getCodexUnreadCount(state.codex);

    const pcBtn = document.getElementById('btn-top-codex');
    if (pcBtn) {
      pcBtn.hidden = total === 0;
      const countEl = document.getElementById('btn-top-codex-count');
      if (countEl) {
        countEl.hidden = unread === 0;
        countEl.textContent = String(unread);
      }
    }

    const mBtn = document.querySelector<HTMLElement>('.m-menu-codex');
    if (mBtn) {
      mBtn.hidden = total === 0;
      const cnt = mBtn.querySelector<HTMLElement>('[data-codex-count]');
      if (cnt) {
        cnt.hidden = unread === 0;
        cnt.textContent = String(unread);
      }
    }
  }

  closeModal(): void {
    document.querySelectorAll('.modal-backdrop').forEach((el) => el.remove());
    this.modalOverlay = null;
    this.journeyView.dispose();
    this.renderJourney();
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  private renderJourney(): void {
    if (this.screen !== 'game') return;
    const state = this.engine.store.getState(), node = this.engine.currentNode();
    const host = document.getElementById('journey-host');
    if (host) this.journeyView.render(host, state, state.player.flags.prologue_completed === true && !state.practice && (!node.mapChoicesOnly || Boolean(state.journey)));
  }

  private resetClimateDisplay(): void {
    this.climateReminders.reset();
    if (this.entityDetail?.isClimateOpen) this.entityDetail.close();
    if (this.currentToast?.hasAttribute('data-climate-reminder')) this.clearToast();
  }

  private clearToast(): void {
    if (this.toastTimer !== null) clearTimeout(this.toastTimer);
    this.toastTimer = null;
    this.currentToast?.remove();
    this.currentToast = null;
  }

  notify(text: string, isError = false, climate = false): void {
    this.clearToast();
    const toast = document.createElement('div');
    toast.className = 'paper-toast' + (isError ? ' is-error' : '');
    if (climate) {
      toast.setAttribute('data-climate-reminder', '');
      toast.setAttribute('role', 'status');
      if (!this.motionEnabled()) toast.style.animation = 'none';
    }
    toast.textContent = text;
    document.body.appendChild(toast);
    this.currentToast = toast;
    this.toastTimer = setTimeout(() => this.clearToast(), 2400);
  }
}
