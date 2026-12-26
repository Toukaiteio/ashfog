import type { ContentRegistry } from '../core/Registry';
import { escapeHtml } from './Modals';

export interface SplitPromptOptions {
  reg: ContentRegistry;
  itemName: string;
  max: number;
  x: number;
  y: number;
  pointerType?: string;
  onConfirm: (count: number) => void;
  onCancel?: () => void;
}

let activeCancel: (() => void) | null = null;

/** 扁平数量确认条：松手位置附近弹出（触屏/窄屏自动居中）；Esc/外部点击取消，Enter/确认完成 */
export function openSplitPrompt(opts: SplitPromptOptions): void {
  if (activeCancel) activeCancel();
  const reg = opts.reg;
  const max = Math.max(1, Math.floor(opts.max));
  let value = Math.min(max, Math.max(1, Math.floor(max / 2)));
  let settled = false;

  const bar = document.createElement('div');
  bar.className = 'split-qty-bar';
  bar.dataset.splitPrompt = '1';
  bar.setAttribute('role', 'dialog');
  bar.tabIndex = -1;
  bar.innerHTML = `
    <span class="split-qty-name">${escapeHtml(opts.itemName)}</span>
    <span class="split-qty-controls">
      <button type="button" class="split-step-btn" data-split-step="-1">${escapeHtml(reg.t('equipment.ui.split_minus'))}</button>
      <span class="split-qty-value">${value}</span>
      <button type="button" class="split-step-btn" data-split-step="1">${escapeHtml(reg.t('equipment.ui.split_plus'))}</button>
    </span>
    <button type="button" class="split-confirm-btn" data-split-confirm="1">${escapeHtml(reg.t('equipment.ui.split_confirm'))}</button>
    <button type="button" class="split-cancel-btn" data-split-cancel="1">${escapeHtml(reg.t('equipment.ui.split_cancel'))}</button>
  `;

  const qtyEl = bar.querySelector<HTMLElement>('.split-qty-value')!;
  const decBtn = bar.querySelector<HTMLButtonElement>('[data-split-step="-1"]')!;
  const incBtn = bar.querySelector<HTMLButtonElement>('[data-split-step="1"]')!;
  const sync = (): void => {
    qtyEl.textContent = String(value);
    decBtn.disabled = value <= 1;
    incBtn.disabled = value >= max;
  };
  sync();

  let outsideTimer: ReturnType<typeof setTimeout> | null = null;
  const onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      cancel();
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      ev.stopPropagation();
      confirm();
    }
  };
  const onOutside = (ev: Event): void => {
    const target = ev.target as Node | null;
    if (target && bar.contains(target)) return;
    cancel();
  };

  const cleanup = (): void => {
    if (outsideTimer !== null) {
      clearTimeout(outsideTimer);
      outsideTimer = null;
    }
    document.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('pointerdown', onOutside, true);
    document.removeEventListener('click', onOutside, true);
    bar.remove();
    if (activeCancel === cancel) activeCancel = null;
  };
  const confirm = (): void => {
    if (settled) return;
    settled = true;
    const chosen = value;
    cleanup();
    opts.onConfirm(chosen);
  };
  const cancel = (): void => {
    if (settled) return;
    settled = true;
    cleanup();
    opts.onCancel?.();
  };
  activeCancel = cancel;

  decBtn.addEventListener('click', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    value = Math.max(1, value - 1);
    sync();
  });
  incBtn.addEventListener('click', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    value = Math.min(max, value + 1);
    sync();
  });
  bar.querySelector<HTMLElement>('[data-split-confirm]')?.addEventListener('click', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    confirm();
  });
  bar.querySelector<HTMLElement>('[data-split-cancel]')?.addEventListener('click', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    cancel();
  });
  bar.addEventListener('pointerdown', (ev) => ev.stopPropagation());

  document.body.appendChild(bar);

  const coarse =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const touchPointer = !!opts.pointerType && opts.pointerType !== 'mouse';
  const centered = touchPointer || coarse || window.innerWidth < 768;
  if (centered) {
    bar.classList.add('is-centered');
  } else {
    const rect = bar.getBoundingClientRect();
    const margin = 8;
    let left = opts.x - rect.width / 2;
    left = Math.min(Math.max(margin, left), Math.max(margin, window.innerWidth - rect.width - margin));
    let top = opts.y + 14;
    if (top + rect.height > window.innerHeight - margin) top = opts.y - rect.height - 14;
    top = Math.min(Math.max(margin, top), Math.max(margin, window.innerHeight - rect.height - margin));
    bar.style.left = `${Math.round(left)}px`;
    bar.style.top = `${Math.round(top)}px`;
  }

  document.addEventListener('keydown', onKeyDown, true);
  // 延迟挂载外部点击监听，避免触发本次拖拽松手后的同回合 click 立即误取消
  outsideTimer = setTimeout(() => {
    outsideTimer = null;
    document.addEventListener('pointerdown', onOutside, true);
    document.addEventListener('click', onOutside, true);
  }, 0);
}
