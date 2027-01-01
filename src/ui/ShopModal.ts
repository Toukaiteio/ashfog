import type { GameEngine } from '../core/GameEngine';
import { currentShop, shopOfferReason } from '../core/systems/shops';
import type { ModalHost } from './Modals';
import { escapeHtml } from './Modals';
import { getAccessibleItemCount } from '../core/itemRouting';

export function openShopModal(host: ModalHost, engine: GameEngine): void {
  const shop = currentShop(engine.store.getState(), engine.reg);
  if (!shop) return;
  const { reg } = engine;
  host.openModal((body, close) => {
    body.classList.add('shop-sheet');
    body.innerHTML = `<div class="modal-head"><h2>${escapeHtml(reg.t(shop.titleKey))}</h2>
      <button type="button" class="link-btn" data-close>${escapeHtml(reg.t('ui.menu.close'))}</button></div>
      <p class="shop-balance" aria-live="polite"></p><div class="shop-goods"></div>`;
    body.querySelector('[data-close]')?.addEventListener('click', close);
    const render = () => {
      const s = engine.store.getState();
      body.querySelector('.shop-balance')!.textContent = reg.t('economy.balance', { balance: (s.wallet?.balance ?? 0).toLocaleString('zh-CN') });
      body.querySelector('.shop-goods')!.innerHTML = shop.offers.map(offer => {
        const item = reg.items.get(offer.itemId);
        const reason = shopOfferReason(s, reg, offer.id);
        return `<div class="shop-row"><div class="shop-item"><span>${escapeHtml(reg.t(item.nameKey))}</span>
          <span class="shop-owned">${escapeHtml(reg.t('economy.owned', { count: getAccessibleItemCount(s, offer.itemId) + (s.bagContents[offer.itemId] ?? 0) }))}</span></div>
          <span class="shop-price">${escapeHtml(reg.t('economy.price', { price: offer.price }))}</span>
          <button type="button" class="hc-btn is-small" data-buy="${escapeHtml(offer.id)}" ${reason ? 'disabled' : ''}
            aria-label="${escapeHtml(`${reg.t('economy.buy')}${reg.t(item.nameKey)}，${reg.t('economy.price', { price: offer.price })}`)}"
            ${reason ? `title="${escapeHtml(reason)}"` : ''}>${escapeHtml(reg.t('economy.buy'))}</button>
          ${reason ? `<span class="shop-reason">${escapeHtml(reason)}</span>` : ''}</div>`;
      }).join('');
    };
    body.addEventListener('click', event => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[data-buy]') : null;
      if (!button || button.disabled) return;
      const offer = shop.offers.find(o => o.id === button.dataset.buy);
      if (!offer) return;
      const bought = engine.dispatch({ type: 'BUY_GOODS', offerId: offer.id });
      render();
      body.querySelector<HTMLButtonElement>(`[data-buy="${offer.id}"]`)?.focus();
      if (bought) host.notify(reg.t('economy.purchased', { name: reg.t(reg.items.get(offer.itemId).nameKey), price: offer.price }));
    });
    render();
  });
}
