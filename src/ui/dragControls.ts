import type { ContentRegistry } from '../core/Registry';
import { escapeHtml } from './Modals';

export type DragMode = 'whole' | 'single' | 'split';

let currentMode: DragMode = 'whole';
const listeners = new Set<(mode: DragMode) => void>();
let docBound = false;

export function getDragMode(): DragMode {
  return currentMode;
}

export function subscribeDragMode(fn: (mode: DragMode) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setDragMode(mode: DragMode): void {
  if (currentMode === mode) return;
  currentMode = mode;
  refreshDragModeSwitches();
  for (const fn of [...listeners]) fn(mode);
}

export function renderDragModeSwitchHtml(reg: ContentRegistry): string {
  const items: Array<[DragMode, string]> = [
    ['whole', reg.t('equipment.ui.drag_whole')],
    ['single', reg.t('equipment.ui.drag_single')],
    ['split', reg.t('equipment.ui.drag_split')],
  ];
  return `<div class="drag-mode-switch" role="group" aria-label="${escapeHtml(reg.t('equipment.ui.drag_whole'))}">${items
    .map(([mode, label]) => {
      const active = mode === currentMode;
      return `<button type="button" class="drag-mode-btn${active ? ' is-active' : ''}" data-drag-mode="${mode}" aria-pressed="${active ? 'true' : 'false'}">${escapeHtml(label)}</button>`;
    })
    .join('')}</div>`;
}

export function refreshDragModeSwitches(scope?: ParentNode): void {
  const root = scope ?? (typeof document !== 'undefined' ? document : null);
  if (!root) return;
  root.querySelectorAll<HTMLElement>('.drag-mode-btn[data-drag-mode]').forEach((btn) => {
    const active = btn.dataset.dragMode === currentMode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

/** 全局模式切换委托（按钮可能随弹窗/面板重绘，文档级监听一次即可） */
export function bindDragModeDelegation(): void {
  if (docBound || typeof document === 'undefined') return;
  docBound = true;
  document.addEventListener('click', (ev) => {
    const target = ev.target as HTMLElement | null;
    const btn = target?.closest<HTMLElement>('[data-drag-mode]');
    if (!btn) return;
    const mode = btn.dataset.dragMode as DragMode;
    if (mode !== 'whole' && mode !== 'single' && mode !== 'split') return;
    ev.preventDefault();
    setDragMode(mode);
  });
}

/** 修饰键优先级高于顶部模式切换：右键 / Alt=单个，Shift / Ctrl=拆分 */
export function resolveDragMode(ev: {
  altKey?: boolean;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  button?: number;
}): DragMode {
  if (ev.button === 2) return 'single';
  if (ev.altKey) return 'single';
  if (ev.shiftKey || ev.ctrlKey) return 'split';
  return currentMode;
}

/** 拖拽真正开始后再捕获指针，保证移出窗口/移出格子仍能收到 move/up。 */
export function captureDragPointer(el: HTMLElement, pointerId: number): void {
  try {
    el.setPointerCapture?.(pointerId);
  } catch {
    // 指针可能已释放；忽略即可，后续仍由 window 的 up/cancel 兜底。
  }
}

export function releaseDragPointer(el: HTMLElement | null, pointerId: number): void {
  if (!el) return;
  try {
    if (el.hasPointerCapture?.(pointerId)) el.releasePointerCapture(pointerId);
  } catch {
    // 捕获可能已随元素移除而失效。
  }
}

export function dragGhostLabel(mode: DragMode, count: number, reg: ContentRegistry): string {
  if (mode === 'whole') return `×${Math.max(1, count)}`;
  if (mode === 'single') return '×1';
  return reg.t('equipment.ui.drag_split');
}

/** 拖拽虚影右下角标签复用格子自身的数量位置，不新增绝对定位角标 */
export function applyDragGhostLabel(ghost: HTMLElement, label: string): void {
  const countEl = ghost.querySelector<HTMLElement>('.pack-slot-count, .bag-slot-count');
  if (countEl) countEl.textContent = label;
}
