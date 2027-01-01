import { Icon } from './components/Icon';

const LONG_PRESS_MS = 320;
const MOVE_CANCEL_PX = 8;

/** 重大剧情选项：整行可预览警告，长按只看提示，不提交选择。 */
export function bindChoiceWarning(btn: HTMLButtonElement, message: string, signal: AbortSignal, inline = false): void {
  const skull = Icon({ name: 'choice_skull', size: 18, className: 'choice-warning' });
  btn.querySelector('.choice-label')!.appendChild(skull);
  btn.removeAttribute('title');

  // 浮层放在按钮外，避免被选项的扫光裁剪和入场位移影响。
  const tip = document.createElement('span');
  tip.id = `choice-warning-${btn.dataset.choiceId}`;
  tip.className = 'choice-warning-tip';
  tip.setAttribute('role', 'tooltip');
  tip.textContent = message;
  if (inline) {
    tip.className = 'choice-warning-inline';
    tip.setAttribute('role', 'note');
    btn.setAttribute('aria-describedby', tip.id);
    btn.querySelector('.choice-main')!.appendChild(tip);
    return;
  }
  tip.hidden = true;
  btn.setAttribute('aria-describedby', tip.id);
  btn.closest('.game-page')!.appendChild(tip);

  let press: PointerEvent | null = null;
  let holdTimer = 0;
  let dismissTimer = 0;
  let blockClick = false;

  function show(): void {
    if (!btn.getClientRects().length || btn.closest('[data-waiting]')) return;
    window.clearTimeout(dismissTimer);
    tip.hidden = false;
    const icon = skull.getBoundingClientRect();
    const row = btn.getBoundingClientRect();
    const { width, height } = tip.getBoundingClientRect();
    const x = icon.left + (icon.width - width) / 2;
    const y = row.top >= height + 16 ? row.top - height - 8 : row.bottom + 8;
    tip.style.left = `${Math.max(8, Math.min(x, window.innerWidth - width - 8))}px`;
    tip.style.top = `${Math.max(8, Math.min(y, window.innerHeight - height - 8))}px`;
  }

  function hide(): void {
    window.clearTimeout(holdTimer);
    window.clearTimeout(dismissTimer);
    press = null;
    tip.hidden = true;
  }

  btn.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') show(); });
  btn.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hide(); });
  btn.addEventListener('focus', () => { if (btn.matches(':focus-visible')) show(); });
  btn.addEventListener('blur', hide);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
  btn.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    blockClick = false;
    if (e.pointerType === 'mouse') return;
    hide();
    press = e;
    holdTimer = window.setTimeout(() => {
      blockClick = true;
      show();
    }, LONG_PRESS_MS);
  });
  btn.addEventListener('pointermove', (e) => {
    if (press?.pointerId !== e.pointerId) return;
    if (Math.hypot(e.clientX - press.clientX, e.clientY - press.clientY) > MOVE_CANCEL_PX) {
      blockClick = true;
      hide();
    }
  });
  btn.addEventListener('pointercancel', hide);
  btn.addEventListener('pointerup', (e) => {
    if (press?.pointerId !== e.pointerId) return;
    window.clearTimeout(holdTimer);
    press = null;
    if (!tip.hidden) dismissTimer = window.setTimeout(hide, 2000);
  });

  // 早于文档上的点击音效和按钮的 performChoice，拦截这次长按产生的合成点击。
  window.addEventListener('click', (e) => {
    if (!blockClick || !btn.contains(e.target as Node)) return;
    blockClick = false;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, { capture: true, signal });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hide();
    if (!press) blockClick = false;
  }, { signal });
  window.addEventListener('pointerdown', (e) => {
    if (!btn.contains(e.target as Node)) hide();
  }, { capture: true, signal });
  window.addEventListener('scroll', hide, { capture: true, signal });
  window.addEventListener('resize', hide, { signal });
  window.addEventListener('blur', hide, { signal });
  signal.addEventListener('abort', () => {
    hide();
    tip.remove();
  }, { once: true });
}
