import type { ContentRegistry } from '../core/Registry';
import type { GameEngine } from '../core/GameEngine';
import type { GlossaryEntry } from '../core/glossary';
import { getUnlockedStages, resolveGlossaryNpcRuntime } from '../core/glossary';
import type { RichTextToken } from '../core/text/richTextParser';
import { escapeHtml } from './Modals';
import { suppressNextEntityClick } from './LogRenderer';

const LONG_PRESS_MS = 320;
const HOVER_OPEN_MS = 260;
const HOVER_CLOSE_DELAY_MS = 120;
const MOVE_CANCEL_PX = 8;
const VIEWPORT_MARGIN = 12;

type OpenMode = 'longpress' | 'hover' | 'pinned';

interface PressSession {
  pointerId: number;
  startX: number;
  startY: number;
  anchor: HTMLElement;
  entry: GlossaryEntry;
  timer: ReturnType<typeof setTimeout> | null;
  triggered: boolean;
}

/**
 * 语义词条详情卡控制器（全端统一 Pointer Events + PC 悬停/单击）：
 * - 纯扁平卡片（#191D21、1px 描边、左侧 2px 语义色竖条），无阴影/渐变/毛玻璃/圆角
 * - 长按 320ms 触发、移动 >8px 取消、拦截后续合成 click 防误补全打字机
 * - PC (hover: hover) 额外支持悬停 260ms 显示（移出关闭）与单击固定显示
 * - 实时从 StateStore 联动 NPC 状态/关系，Esc / 外部点击 / 滚动立即关闭
 */
export class EntityDetailController {
  private cardEl: HTMLElement | null = null;
  private currentEntry: GlossaryEntry | null = null;
  private currentAnchor: HTMLElement | null = null;
  private mode: OpenMode | null = null;

  private press: PressSession | null = null;
  private hoverOpenTimer: ReturnType<typeof setTimeout> | null = null;
  private hoverCloseTimer: ReturnType<typeof setTimeout> | null = null;
  private unsubStore: (() => void) | null = null;
  private clickSuppressUntil = 0;

  private readonly canHover: boolean;

  constructor(
    private readonly engine: GameEngine,
    private readonly reg: ContentRegistry,
    private readonly getMotionEnabled: () => boolean,
  ) {
    this.canHover = typeof window !== 'undefined' && (window.matchMedia?.('(hover: hover)').matches ?? false);
    this.bindDocumentListeners();
  }

  /** 词条 Token 是否可交互：必须有 entityId 且在词条注册表中存在有效数据 */
  isTokenInteractive(token: Extract<RichTextToken, { kind: 'entity' }>): boolean {
    return !!token.entityId && this.reg.glossary.has(token.entityId);
  }

  /** 判断目标元素是否已绑定在 document 上（外部调用方在容器内做事件委托） */
  private bindDocumentListeners(): void {
    document.addEventListener('pointerdown', this.onDocPointerDown, true);
    document.addEventListener('pointermove', this.onDocPointerMove, true);
    document.addEventListener('pointerup', this.onDocPointerUp, true);
    document.addEventListener('pointercancel', this.onDocPointerCancel, true);
    document.addEventListener('contextmenu', this.onContextMenu, true);
    document.addEventListener('click', this.onDocClickCapture, true);
    document.addEventListener('mouseover', this.onDocMouseOver, true);
    document.addEventListener('mouseout', this.onDocMouseOut, true);
    document.addEventListener('keydown', this.onKeyDown, true);
    document.addEventListener('scroll', this.onAnyScroll, true);
    window.addEventListener('resize', this.onWindowResize);

    this.unsubStore = this.engine.store.subscribe(() => {
      // 实时联动：卡片打开期间若 NPC 状态变化或锚点被移除，刷新或关闭
      if (!this.currentEntry || !this.cardEl) return;
      if (!this.currentAnchor?.isConnected) {
        this.close();
        return;
      }
      this.renderCardContent(this.currentEntry);
      this.positionCard(this.currentAnchor);
    });
  }

  dispose(): void {
    this.close();
    document.removeEventListener('pointerdown', this.onDocPointerDown, true);
    document.removeEventListener('pointermove', this.onDocPointerMove, true);
    document.removeEventListener('pointerup', this.onDocPointerUp, true);
    document.removeEventListener('pointercancel', this.onDocPointerCancel, true);
    document.removeEventListener('contextmenu', this.onContextMenu, true);
    document.removeEventListener('click', this.onDocClickCapture, true);
    document.removeEventListener('mouseover', this.onDocMouseOver, true);
    document.removeEventListener('mouseout', this.onDocMouseOut, true);
    document.removeEventListener('keydown', this.onKeyDown, true);
    document.removeEventListener('scroll', this.onAnyScroll, true);
    window.removeEventListener('resize', this.onWindowResize);
    this.unsubStore?.();
    this.unsubStore = null;
  }

  /* ================= 卡片渲染与定位 ================= */

  openFor(anchor: HTMLElement, mode: OpenMode): void {
    const id = anchor.dataset.entityId;
    if (!id) return;
    const entry = this.reg.glossary.tryGet(id);
    if (!entry) return;

    // 同一张卡已打开时再次触发：固定模式下单击切换为关闭；长按重开只刷新内容
    if (this.currentAnchor === anchor && this.cardEl && this.mode === 'pinned' && mode === 'pinned') {
      this.close();
      return;
    }

    this.clearHoverTimers();
    this.mode = mode;
    this.currentEntry = entry;
    this.currentAnchor = anchor;
    this.anchorPressVisual(anchor, false);

    const card = this.ensureCardElement();
    card.dataset.entityId = entry.id;
    card.dataset.entityType = entry.type;
    card.style.setProperty('--rt-accent', `var(--rt-color-${entry.type})`);
    card.hidden = false;
    card.dataset.openMode = mode;
    this.renderCardContent(entry);
    this.positionCard(anchor);
  }

  close(): void {
    this.clearHoverTimers();
    if (this.press?.timer) clearTimeout(this.press.timer);
    if (this.press) this.anchorPressVisual(this.press.anchor, false);
    this.press = null;
    this.mode = null;
    this.currentEntry = null;
    this.currentAnchor = null;
    if (this.cardEl) this.cardEl.hidden = true;
  }

  get isOpen(): boolean {
    return !!this.cardEl && !this.cardEl.hidden;
  }

  get activeMode(): OpenMode | null {
    return this.mode;
  }

  private ensureCardElement(): HTMLElement {
    if (this.cardEl && this.cardEl.isConnected) return this.cardEl;
    const el = document.createElement('div');
    el.className = 'entity-detail-card';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-live', 'polite');
    el.hidden = true;
    el.addEventListener('mouseenter', () => {
      if (this.mode === 'hover') this.clearHoverTimers();
    });
    el.addEventListener('mouseleave', (ev) => {
      if (this.mode !== 'hover') return;
      // 若鼠标移回词条则不关，否则延迟关闭
      const related = ev.relatedTarget as HTMLElement | null;
      if (related && this.currentAnchor?.contains(related)) return;
      this.scheduleHoverClose();
    });
    document.body.appendChild(el);
    this.cardEl = el;
    return el;
  }

  private renderCardContent(entry: GlossaryEntry): void {
    const card = this.ensureCardElement();
    const title = this.reg.t(entry.titleKey);
    const typeLabel = this.reg.t(`glossary.type.${entry.type}`);
    const description = this.reg.t(entry.baseDescriptionKey);

    const state = this.engine.store.getState();
    const stages = getUnlockedStages(entry, state.codex?.entries[entry.id]);
    const npcMeta = entry.linkedNpcId ? this.reg.npcs.tryGet(entry.linkedNpcId) : undefined;
    const npcInfo = resolveGlossaryNpcRuntime(entry, state, npcMeta);
    const itemCount = entry.linkedItemId ? (state.inventory[entry.linkedItemId] ?? 0) : null;

    const metaLines: string[] = [];
    if (npcInfo) {
      const statusText = this.reg.t(npcInfo.statusKey);
      const relText = this.reg.t(npcInfo.relationshipKey);
      metaLines.push(
        `<div class="edc-live-status"><span data-field="npc-status">${escapeHtml(this.reg.t('glossary.card.npc_status', { status: statusText }))}</span><span class="edc-live-sep"> · </span><span data-field="npc-relation">${escapeHtml(this.reg.t('glossary.card.npc_relation', { relationship: relText }))}</span></div>`,
      );
    }
    if (itemCount !== null) {
      metaLines.push(
        `<div class="edc-live-status">${escapeHtml(this.reg.t('glossary.card.inventory', { count: itemCount }))}</div>`,
      );
    }

    const stagesHtml = stages
      .map((st, idx) => `<div class="edc-stage${idx === stages.length - 1 && stages.length > 1 ? ' is-latest' : ''}">${escapeHtml(this.reg.t(st.textKey))}</div>`)
      .join('');

    card.innerHTML = `
      <div class="edc-head">
        <span class="edc-title">${escapeHtml(title)}</span>
        <span class="edc-type">${escapeHtml(typeLabel)}</span>
      </div>
      ${metaLines.length ? `<div class="edc-meta">${metaLines.join('')}</div>` : ''}
      <p class="edc-desc">${escapeHtml(description)}</p>
      ${stagesHtml ? `<div class="edc-stages">${stagesHtml}</div>` : ''}
    `;
  }

  private positionCard(anchor: HTMLElement): void {
    const card = this.cardEl;
    if (!card) return;

    // 先复位以便测量真实尺寸
    card.style.visibility = 'hidden';
    card.style.left = '0px';
    card.style.top = '0px';
    card.style.maxWidth = `min(280px, calc(100vw - ${VIEWPORT_MARGIN * 2}px))`;

    const anchorRect = anchor.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    const cardW = Math.min(cardRect.width, window.innerWidth - VIEWPORT_MARGIN * 2);
    const cardH = cardRect.height;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // 优先正上方；上方空间不足则翻转正下方
    let top = anchorRect.top - cardH - 8;
    if (top < VIEWPORT_MARGIN) {
      top = anchorRect.bottom + 8;
    }
    // 若下方也超出视口底部，则整体钳制在视口内
    if (top + cardH > vh - VIEWPORT_MARGIN) {
      top = Math.max(VIEWPORT_MARGIN, vh - cardH - VIEWPORT_MARGIN);
    }

    // 水平中心对齐词条，钳制在 12px 安全边距内
    const anchorCenterX = anchorRect.left + anchorRect.width / 2;
    let left = anchorCenterX - cardW / 2;
    left = Math.max(VIEWPORT_MARGIN, Math.min(vw - VIEWPORT_MARGIN - cardW, left));

    card.style.left = `${Math.round(left)}px`;
    card.style.top = `${Math.round(top)}px`;
    card.style.visibility = 'visible';
  }

  /* ================= 长按手势（全端 Pointer Events） ================= */

  private onDocPointerDown = (ev: PointerEvent): void => {
    const target = ev.target as HTMLElement | null;

    // 点击已打开的卡片本体：不关闭，也不触发词条长按
    if (this.cardEl && !this.cardEl.hidden && target?.closest('.entity-detail-card')) {
      return;
    }

    // 点击外部任意位置：立即关闭（词条本身的外部逻辑在后续 click 里走固定/切换）
    if (this.isOpen && this.mode !== 'hover') {
      const inAnchor = this.currentAnchor && target && this.currentAnchor.contains(target);
      if (!inAnchor) this.close();
    }

    // 只响应主键（鼠标左键 / 触屏单指）
    if (ev.button !== 0) return;

    const entityEl = target?.closest<HTMLElement>('.rt-entity.is-interactive[data-entity-id]') ?? null;
    if (!entityEl) return;
    const id = entityEl.dataset.entityId;
    const entry = id ? this.reg.glossary.tryGet(id) : undefined;
    if (!entry) return;

    // 已在词条上触发了悬停预览时，按下鼠标准备点击固定/长按
    this.clearHoverTimers();
    const session: PressSession = {
      pointerId: ev.pointerId,
      startX: ev.clientX,
      startY: ev.clientY,
      anchor: entityEl,
      entry,
      timer: null,
      triggered: false,
    };
    session.timer = setTimeout(() => {
      this.fireLongPress(session);
    }, LONG_PRESS_MS);

    this.press = session;
    this.anchorPressVisual(entityEl, true);
  };

  private fireLongPress(session: PressSession): void {
    if (this.press !== session || session.triggered) return;
    session.triggered = true;
    if (session.timer) clearTimeout(session.timer);
    session.timer = null;

    this.anchorPressVisual(session.anchor, false);
    // 长按成功打开详情卡并进入固定模式，松开手指不关闭
    this.openFor(session.anchor, 'longpress');

    // 触觉反馈（未开启减弱动效时）
    if (this.getMotionEnabled() && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(15); } catch { /* ignore */ }
    }

    // 拦截该次长按引发的后续合成 click，避免误触发「点击日志补全打字机」或关闭刚弹出的卡片
    suppressNextEntityClick();
    this.clickSuppressUntil = performance.now() + 700;
  }

  private onDocPointerMove = (ev: PointerEvent): void => {
    const s = this.press;
    if (!s || s.triggered || s.pointerId !== ev.pointerId) return;
    const dx = ev.clientX - s.startX;
    const dy = ev.clientY - s.startY;
    if (Math.hypot(dx, dy) > MOVE_CANCEL_PX) {
      // 手指移动超过 8px（正在滚动剧情），立即取消长按计时
      if (s.timer) clearTimeout(s.timer);
      this.anchorPressVisual(s.anchor, false);
      this.press = null;
    }
  };

  private onDocPointerUp = (ev: PointerEvent): void => {
    const s = this.press;
    if (!s || s.pointerId !== ev.pointerId) return;
    if (s.timer) clearTimeout(s.timer);
    this.anchorPressVisual(s.anchor, false);
    this.press = null;
  };

  private onDocPointerCancel = (ev: PointerEvent): void => {
    this.onDocPointerUp(ev);
  };

  private onContextMenu = (ev: MouseEvent): void => {
    const target = ev.target as HTMLElement | null;
    if (target?.closest('.rt-entity.is-interactive') || target?.closest('.entity-detail-card')) {
      ev.preventDefault();
    }
  };

  private onDocClickCapture = (ev: MouseEvent): void => {
    // 1) 长按刚触发后的合成 click：直接吞掉，阻止冒泡到日志区/按钮
    if (this.press?.triggered || performance.now() < this.clickSuppressUntil) {
      this.clickSuppressUntil = 0;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      this.press = null;
      return;
    }

    const target = ev.target as HTMLElement | null;

    // 2) 卡片内部的点击不向外冒泡
    if (this.cardEl && target?.closest('.entity-detail-card')) {
      ev.stopImmediatePropagation();
      return;
    }

    // 3) 点击可交互词条：PC 单击固定显示（再次单击已固定的同一词条则关闭）
    const entityEl = target?.closest<HTMLElement>('.rt-entity.is-interactive[data-entity-id]') ?? null;
    if (entityEl) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      if (this.currentAnchor === entityEl && this.isOpen && (this.mode === 'pinned' || this.mode === 'longpress')) {
        this.close();
      } else {
        this.openFor(entityEl, 'pinned');
      }
    }
  };

  /* ================= PC 悬停补充（仅 @media (hover: hover) 设备） ================= */

  private onDocMouseOver = (ev: MouseEvent): void => {
    if (!this.canHover) return;
    const target = ev.target as HTMLElement | null;

    // 鼠标从外部移入已打开的卡片内部：取消关闭
    if (this.mode === 'hover' && this.cardEl && target?.closest('.entity-detail-card')) {
      this.clearHoverTimers();
      return;
    }

    const entityEl = target?.closest<HTMLElement>('.rt-entity.is-interactive[data-entity-id]') ?? null;
    if (!entityEl) return;
    // 鼠标已在同一词条内移动（子元素切换）：不重置计时器
    if (this.press && !this.press.triggered) return;
    if (this.currentAnchor === entityEl && this.isOpen && this.mode !== 'pinned') {
      this.clearHoverCloseTimer();
      return;
    }

    this.clearHoverTimers();
    this.hoverOpenTimer = setTimeout(() => {
      this.hoverOpenTimer = null;
      // 若鼠标悬停期间用户已点开固定卡，不覆盖 pinned 模式
      if (this.mode === 'pinned' || this.mode === 'longpress') return;
      if (!entityEl.isConnected) return;
      this.openFor(entityEl, 'hover');
    }, HOVER_OPEN_MS);
  };

  private onDocMouseOut = (ev: MouseEvent): void => {
    if (!this.canHover) return;
    const target = ev.target as HTMLElement | null;
    const entityEl = target?.closest<HTMLElement>('.rt-entity.is-interactive[data-entity-id]') ?? null;

    if (entityEl) {
      // 移出到该词条内部不处理
      const related = ev.relatedTarget as HTMLElement | null;
      if (related && entityEl.contains(related)) return;

      if (this.hoverOpenTimer) {
        clearTimeout(this.hoverOpenTimer);
        this.hoverOpenTimer = null;
      }
      // 仅「移出关闭」模式（hover）在移出词条后关闭；pinned/longpress 模式保持打开
      if (this.mode === 'hover' && this.currentAnchor === entityEl) {
        this.scheduleHoverClose();
      }
      return;
    }

    // 从卡片移出（mouseout 的 target 是卡片内部元素）
    if (this.mode === 'hover' && this.cardEl && target && this.cardEl.contains(target)) {
      const related = ev.relatedTarget as HTMLElement | null;
      if (related && (this.cardEl.contains(related) || this.currentAnchor?.contains(related))) return;
      this.scheduleHoverClose();
    }
  };

  private scheduleHoverClose(): void {
    this.clearHoverCloseTimer();
    this.hoverCloseTimer = setTimeout(() => {
      this.hoverCloseTimer = null;
      if (this.mode === 'hover') this.close();
    }, HOVER_CLOSE_DELAY_MS);
  }

  private clearHoverCloseTimer(): void {
    if (this.hoverCloseTimer) {
      clearTimeout(this.hoverCloseTimer);
      this.hoverCloseTimer = null;
    }
  }

  private clearHoverTimers(): void {
    if (this.hoverOpenTimer) {
      clearTimeout(this.hoverOpenTimer);
      this.hoverOpenTimer = null;
    }
    this.clearHoverCloseTimer();
  }

  /* ================= 键盘与全局关闭事件 ================= */

  private onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape') {
      if (this.isOpen) {
        this.close();
        ev.preventDefault();
      }
      return;
    }
    const target = ev.target as HTMLElement | null;
    if (!target || !target.classList?.contains('rt-entity') || !target.classList.contains('is-interactive')) return;
    if (ev.key === 'Enter' || ev.key === ' ') {
      // 防止 Enter / Space 冒泡触发全局「补全打字机」
      ev.preventDefault();
      ev.stopImmediatePropagation();
      if (this.currentAnchor === target && this.isOpen && this.mode === 'pinned') {
        this.close();
      } else {
        this.openFor(target, 'pinned');
      }
    }
  };

  private onAnyScroll = (ev: Event): void => {
    // 卡片自身内容若发生滚动不关；日志区或窗口滚动立即关闭，避免卡片漂移到错位位置
    const target = ev.target;
    if (target === this.cardEl) return;
    if (this.isOpen) this.close();
  };

  private onWindowResize = (): void => {
    if (this.isOpen) this.close();
  };

  private anchorPressVisual(anchor: HTMLElement | null, on: boolean): void {
    if (anchor && anchor.isConnected) {
      anchor.classList.toggle('is-pressing', on);
    }
  }
}
