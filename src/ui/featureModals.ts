import type { GameEngine } from '../core/GameEngine';
import { refreshNpcDynamic, acceptBulletinNote } from '../core/systems/npcEco';
import { isLinaBarterCostDoubled } from '../core/systems/linaBarter';
import { GameEngine as EngineClass } from '../core/GameEngine';
import type { Command, ItemContainerId } from '../core/types';
import type { ModalHost } from './Modals';
import { escapeHtml } from './Modals';
import { renderInlineRichHtml } from './richInlineHtml';
import {
  NOAH_BAG_ITEM_ID,
  bagContentsUsed,
  getItemDisplayDesc,
  getItemDisplayName,
  isNoahBagEquipped,
  mainPackUsedSlots,
} from '../core/equipment';
import { getEnumerableGiftTargets, isGiftableItem } from '../core/gifts';
import {
  getEffectiveBagStacks,
  getEffectiveInventoryStacks,
  getEffectiveStorageSlots,
} from '../core/itemStacks';
import {
  PARTY_POCKET_SLOTS,
  canUsePartyPocketAsTarget,
  getActivePartyPocketEntries,
  getLegacyPartyPocketEntries,
  getPartyPocketStacks,
  isPartyPocketContainer,
  partyPocketContainerId,
  partyPocketNpcId,
} from '../core/partyPockets';
import { getMainPackSlots, itemRarityOf, rarityAttr } from './equipmentView';
import { STORAGE_SLOTS, getStorageSlots } from '../core/storageGrid';
import {
  applyDragGhostLabel,
  bindDragModeDelegation,
  captureDragPointer,
  dragGhostLabel,
  releaseDragPointer,
  renderDragModeSwitchHtml,
  resolveDragMode,
  type DragMode,
} from './dragControls';
import { hallStatusLine } from './HallCommunityView';
import { openSplitPrompt } from './splitPrompt';

type ContainerId = ItemContainerId;

interface StorageDragSource {
  pointerId: number;
  startX: number;
  startY: number;
  el: HTMLElement;
  itemId: string;
  container: ContainerId;
  /** 渲染格位索引（储物箱即 0..39 格位；主背包/包内为渲染格索引） */
  slotIndex: number;
  /** 来源堆叠索引（主背包/包内即堆叠列表索引；储物箱等同格位索引） */
  stackIndex: number;
  sourceCount: number;
  mode: DragMode;
  isRightButton: boolean;
}

interface StorageDropTarget {
  container: ContainerId;
  slotIndex?: number;
  stackIndex?: number;
  itemId?: string;
  highlightEl: HTMLElement;
  /** true 表示落在整栏空白处，而非某个具体格子 */
  isColumn?: boolean;
}

interface ActiveStorageDrag extends StorageDragSource {
  offsetX: number;
  offsetY: number;
  ghost: HTMLElement;
  dropTargetEl: HTMLElement | null;
  dropTarget: StorageDropTarget | null;
}

/** 宿舍储物箱弹窗：三栏固定格位 Grid，支持整组/单个/拆分三态拖拽与跨容器合并/交换/精确落位 */
export function openStorageModal(host: ModalHost, engine: GameEngine, closeHost: () => void): void {
  void closeHost;
  host.openModal((body, close) => {
    const reg = engine.reg;
    bindDragModeDelegation();
    let pending: StorageDragSource | null = null;
    let active: ActiveStorageDrag | null = null;
    let suppressClickUntil = 0;
    let suppressContextUntil = 0;

    const cardHtml = (
      container: ContainerId,
      slotIndex: number,
      stackIndex: number,
      itemId: string,
      count: number,
      ghost = false,
    ): string => {
      const state = engine.store.getState();
      const name = getItemDisplayName(reg, state, itemId);
      const rarity = itemRarityOf(engine, state, itemId);
      if (ghost) {
        return `<div class="pack-slot is-ghost storage-slot" ${rarityAttr(rarity)}>
          <div class="pack-slot-top"><span class="pack-slot-name">${escapeHtml(name)}</span></div>
          <div class="pack-slot-bottom"><span class="pack-ghost-badge">${escapeHtml(reg.t('equipment.ui.bag_occupied_badge'))}</span><span class="pack-slot-count">×${count}</span></div>
        </div>`;
      }
      return `<div class="pack-slot storage-slot" ${rarityAttr(rarity)} data-grid-container="${container}" data-slot-index="${slotIndex}" data-stack-index="${stackIndex}" data-item-id="${escapeHtml(itemId)}" tabindex="0">
        <div class="pack-slot-top"><span class="pack-slot-name">${escapeHtml(name)}</span></div>
        <div class="pack-slot-bottom"><span class="pack-slot-count">×${count}</span></div>
      </div>`;
    };

    const emptyHtml = (container: ContainerId, slotIndex: number): string =>
      `<div class="pack-slot is-empty storage-slot" data-grid-container="${container}" data-slot-index="${slotIndex}" aria-hidden="true"></div>`;

    const clearDropHighlight = (drag: ActiveStorageDrag): void => {
      if (drag.dropTargetEl) {
        drag.dropTargetEl.classList.remove('is-drop-target');
        drag.dropTargetEl = null;
      }
      drag.dropTarget = null;
    };

    const cleanupActive = (): void => {
      if (active) {
        releaseDragPointer(active.el, active.pointerId);
        clearDropHighlight(active);
        active.ghost.remove();
        active.el.classList.remove('storage-drag-source');
        document.body.classList.remove('is-dragging-pack-item');
        active = null;
      }
      if (pending) releaseDragPointer(pending.el, pending.pointerId);
      pending = null;
    };

    const resolveDropTarget = (x: number, y: number): StorageDropTarget | null => {
      const under = document.elementFromPoint(x, y) as HTMLElement | null;
      if (!under) return null;
      const slot = under.closest<HTMLElement>('.storage-slot[data-grid-container][data-slot-index]');
      if (slot && body.contains(slot)) {
        const container = slot.dataset.gridContainer as ContainerId;
        if (isPartyPocketContainer(container)) {
          const npcId = partyPocketNpcId(container);
          if (!npcId || !canUsePartyPocketAsTarget(engine.store.getState(), npcId)) return null;
        }
        const slotIndex = Number(slot.dataset.slotIndex);
        if (slot.dataset.itemId) {
          const stackIndex = Number(slot.dataset.stackIndex ?? slot.dataset.slotIndex);
          return { container, slotIndex, stackIndex, itemId: slot.dataset.itemId, highlightEl: slot };
        }
        return { container, slotIndex, highlightEl: slot };
      }
      const anySlot = under.closest<HTMLElement>('.storage-slot');
      if (anySlot && body.contains(anySlot)) return null; // 虚化占用格不可作为落点
      const col = under.closest<HTMLElement>('.storage-col[data-container]');
      if (col && body.contains(col)) {
        const container = col.dataset.container as ContainerId;
        if (isPartyPocketContainer(container)) {
          const npcId = partyPocketNpcId(container);
          if (!npcId || !canUsePartyPocketAsTarget(engine.store.getState(), npcId)) return null;
        }
        const empty = col.querySelector<HTMLElement>('.storage-slot.is-empty[data-slot-index]');
        return {
          container,
          slotIndex: empty ? Number(empty.dataset.slotIndex) : undefined,
          highlightEl: col,
          isColumn: true,
        };
      }
      return null;
    };

    const render = () => {
      const s = engine.store.getState();
      const bagEquipped = isNoahBagEquipped(s);
      const bagName = getItemDisplayName(reg, s, NOAH_BAG_ITEM_ID);

      // 随身背包 8 格（保留未装备诺亚的包虚化占位；按堆叠布局展示拆分格）
      const invCells = getMainPackSlots(s)
        .map((slot, idx) => {
          if (slot.kind === 'empty') return emptyHtml('inventory', idx);
          if (slot.kind === 'ghost') return cardHtml('inventory', idx, -1, slot.itemId!, slot.count ?? 1, true);
          return cardHtml('inventory', idx, slot.stackIndex ?? idx, slot.itemId!, slot.count ?? 1);
        })
        .join('');

      // 诺亚的包 6 格（仅装备时显示，按堆叠布局保留同物品独立格）
      const bagStacks = getEffectiveBagStacks(s);
      const bagCells = bagEquipped
        ? Array.from({ length: Math.max(6, bagStacks.length) }, (_, idx) => {
            const st = bagStacks[idx];
            return st ? cardHtml('bag', idx, idx, st.itemId, st.count) : emptyHtml('bag', idx);
          }).join('')
        : '';

      // 储物箱固定 40 格：不按物品名排序，严格按用户拖拽后的位置渲染
      const storageSlots = getStorageSlots(s);
      const storageUsed = storageSlots.filter(Boolean).length;
      const storageCells = storageSlots
        .map((occ, idx) => (occ ? cardHtml('storage', idx, idx, occ.itemId, occ.count) : emptyHtml('storage', idx)))
        .join('');

      const activePockets = getActivePartyPocketEntries(s);
      const legacyPockets = getLegacyPartyPocketEntries(s);

      const colHeader = (titleHtml: string, container: ContainerId, used: number, total: number, showWithdraw = true): string => `
        <div class="storage-col-head">
          <h3 class="storage-col-title">${titleHtml}</h3>
          <span class="storage-col-count">${escapeHtml(reg.t('ui.hud.pack_slots', { used, total }))}</span>
          <div class="storage-col-actions">
            <button type="button" class="storage-batch-btn" data-batch="in" data-container="${container}">${escapeHtml(reg.t('buff.storage.deposit_all'))}</button>
            ${showWithdraw ? `<button type="button" class="storage-batch-btn" data-batch="out" data-container="${container}">${escapeHtml(reg.t('buff.storage.withdraw_all'))}</button>` : ''}
          </div>
        </div>`;

      const pocketCol = (entry: { npcId: string; stacks: Array<{ itemId: string; count: number }> }, legacy: boolean): string => {
        const container = partyPocketContainerId(entry.npcId);
        const name = reg.npcs.tryGet(entry.npcId)?.name ?? entry.npcId;
        const title = legacy
          ? reg.t('equipment.ui.party_pocket_legacy_title', { name })
          : reg.t('equipment.ui.party_pocket_title', { name });
        const cells = Array.from({ length: Math.max(PARTY_POCKET_SLOTS, entry.stacks.length) }, (_, idx) => {
          const st = entry.stacks[idx];
          return st ? cardHtml(container, idx, idx, st.itemId, st.count) : emptyHtml(container, idx);
        }).join('');
        return `<div class="storage-col" data-container="${container}">
          ${colHeader(escapeHtml(title), container, entry.stacks.length, PARTY_POCKET_SLOTS, !legacy)}
          <div class="storage-grid">${cells}</div>
        </div>`;
      };

      const inventoryCol = `<div class="storage-col" data-container="inventory">
        ${colHeader(escapeHtml(reg.t('buff.storage.bag')), 'inventory', mainPackUsedSlots(s), 8, false)}
        <div class="storage-grid">${invCells}</div>
      </div>`;
      const bagCol = bagEquipped
        ? `<div class="storage-col" data-container="bag">
            ${colHeader(escapeHtml(bagName), 'bag', bagContentsUsed(s), 6)}
            <div class="storage-grid">${bagCells}</div>
          </div>`
        : '';
      const pocketCols = [
        ...activePockets.map((entry) => pocketCol(entry, false)),
        ...legacyPockets.map((entry) => pocketCol(entry, true)),
      ].join('');
      const storageCol = `<div class="storage-col" data-container="storage">
        ${colHeader(escapeHtml(reg.t('buff.storage.chest')), 'storage', storageUsed, STORAGE_SLOTS)}
        <div class="storage-grid-scroll"><div class="storage-grid">${storageCells}</div></div>
      </div>`;
      const colCount = 2 + (bagEquipped ? 1 : 0) + activePockets.length + legacyPockets.length;
      const colsClass = colCount === 3 ? ' is-three' : colCount > 3 ? ' is-many' : '';

      body.innerHTML = `
        <div class="modal-head">
          <h2>${escapeHtml(reg.t('buff.storage.title'))}</h2>
          <div class="modal-head-actions">
            ${renderDragModeSwitchHtml(reg)}
            <button type="button" class="link-btn" data-close="1">${escapeHtml(reg.t('buff.storage.close'))}</button>
          </div>
        </div>
        <div class="storage-cols${colsClass}">${inventoryCol}${bagCol}${pocketCols}${storageCol}</div>`;

      body.querySelector('[data-close]')?.addEventListener('click', close);
      body.querySelectorAll<HTMLElement>('[data-batch]').forEach((btn) => {
        btn.addEventListener('click', () => {
          engine.dispatch({
            type: 'STORAGE_TRANSFER_ALL',
            toStorage: btn.dataset.batch === 'in',
            container: btn.dataset.container as ContainerId,
          });
          render();
        });
      });
    };

    const abortController = new AbortController();
    const { signal } = abortController;
    const observer = new MutationObserver(() => {
      if (!body.isConnected) {
        cleanupActive();
        abortController.abort();
        observer.disconnect();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    signal.addEventListener('abort', cleanupActive);

    // 固定格子拖拽：整组/单个/拆分、同容器空格拆分、跨容器合并/交换；无效区域取消
    body.addEventListener(
      'pointerdown',
      (ev) => {
        if (ev.button !== 0 && ev.button !== 2) return;
        const target = ev.target as HTMLElement | null;
        if (!target || target.closest('button, .split-qty-bar')) return;
        const slotEl = target.closest<HTMLElement>(
          '.storage-slot[data-item-id][data-grid-container][data-slot-index]',
        );
        if (!slotEl) return;
        const container = slotEl.dataset.gridContainer as ContainerId;
        const slotIndex = Number(slotEl.dataset.slotIndex);
        const stackIndex = Number(slotEl.dataset.stackIndex ?? slotEl.dataset.slotIndex);
        const state = engine.store.getState();
        let sourceCount = 0;
        if (container === 'inventory') sourceCount = getEffectiveInventoryStacks(state)[stackIndex]?.count ?? 0;
        else if (container === 'bag') sourceCount = getEffectiveBagStacks(state)[stackIndex]?.count ?? 0;
        else if (isPartyPocketContainer(container)) {
          const npcId = partyPocketNpcId(container);
          sourceCount = npcId ? getPartyPocketStacks(state, npcId)[stackIndex]?.count ?? 0 : 0;
        } else sourceCount = getEffectiveStorageSlots(state)[stackIndex]?.count ?? 0;
        if (sourceCount <= 0) return;
        pending = {
          pointerId: ev.pointerId,
          startX: ev.clientX,
          startY: ev.clientY,
          el: slotEl,
          itemId: slotEl.dataset.itemId!,
          container,
          slotIndex,
          stackIndex,
          sourceCount,
          mode: resolveDragMode(ev),
          isRightButton: ev.button === 2,
        };
      },
      { signal },
    );

    document.addEventListener(
      'pointermove',
      (ev) => {
        if (pending && !active && ev.pointerId === pending.pointerId) {
          if (Math.hypot(ev.clientX - pending.startX, ev.clientY - pending.startY) < 8) return;
          const rect = pending.el.getBoundingClientRect();
          const ghost = pending.el.cloneNode(true) as HTMLElement;
          ghost.classList.remove('storage-drag-source', 'is-drop-target');
          ghost.classList.add('pack-drag-ghost');
          ghost.removeAttribute('tabindex');
          ghost.style.width = `${Math.round(rect.width)}px`;
          ghost.style.height = `${Math.round(rect.height)}px`;
          ghost.style.left = `${Math.round(ev.clientX - (pending.startX - rect.left))}px`;
          ghost.style.top = `${Math.round(ev.clientY - (pending.startY - rect.top))}px`;
          applyDragGhostLabel(ghost, dragGhostLabel(pending.mode, pending.sourceCount, reg));
          document.body.appendChild(ghost);
          pending.el.classList.add('storage-drag-source');
          document.body.classList.add('is-dragging-pack-item');
          if (pending.isRightButton) suppressContextUntil = performance.now() + 1000;
          active = {
            ...pending,
            offsetX: pending.startX - rect.left,
            offsetY: pending.startY - rect.top,
            ghost,
            dropTargetEl: null,
            dropTarget: null,
          };
          captureDragPointer(active.el, ev.pointerId);
          ev.preventDefault();
        }
        if (!active || ev.pointerId !== active.pointerId) return;
        active.ghost.style.left = `${Math.round(ev.clientX - active.offsetX)}px`;
        active.ghost.style.top = `${Math.round(ev.clientY - active.offsetY)}px`;
        const nextTarget = resolveDropTarget(ev.clientX, ev.clientY);
        const nextEl = nextTarget?.highlightEl ?? null;
        if (nextEl !== active.dropTargetEl) {
          if (active.dropTargetEl) active.dropTargetEl.classList.remove('is-drop-target');
          active.dropTargetEl = nextEl;
          nextEl?.classList.add('is-drop-target');
        }
        active.dropTarget = nextTarget;
        ev.preventDefault();
      },
      { signal, passive: false },
    );

    const finishDrag = (ev: PointerEvent, cancelled: boolean): void => {
      if (!pending && !active) return;
      const pointerId = active?.pointerId ?? pending?.pointerId;
      if (ev.pointerId !== pointerId) return;
      if (!active) {
        if (pending) releaseDragPointer(pending.el, pending.pointerId);
        pending = null;
        return;
      }
      const drag = active;
      pending = null;
      active = null;
      releaseDragPointer(drag.el, drag.pointerId);
      suppressClickUntil = performance.now() + 300;
      if (drag.isRightButton) suppressContextUntil = performance.now() + 300;
      const target = cancelled ? null : resolveDropTarget(ev.clientX, ev.clientY);
      clearDropHighlight(drag);
      drag.ghost.remove();
      drag.el.classList.remove('storage-drag-source');
      document.body.classList.remove('is-dragging-pack-item');

      if (!target) return; // 无效区域：自动取消本次拖动，不改任何状态
      // 拖回原格自身取消无事发生
      if (
        target.container === drag.container &&
        target.stackIndex !== undefined &&
        target.stackIndex === drag.stackIndex
      ) {
        return;
      }

      const params: Extract<Command, { type: 'MOVE_ITEM' }> = {
        type: 'MOVE_ITEM',
        itemId: drag.itemId,
        from: drag.container,
        to: target.container,
        fromStack: drag.stackIndex,
      };
      if (drag.container === 'storage') params.fromSlot = drag.slotIndex;
      if (target.container === 'storage') {
        if (target.slotIndex !== undefined) params.toSlot = target.slotIndex;
      } else if (target.stackIndex !== undefined) {
        params.targetStack = target.stackIndex;
        if (target.itemId) params.targetItemId = target.itemId;
      } else if (target.slotIndex !== undefined && !(target.isColumn && target.container !== drag.container)) {
        params.toSlot = target.slotIndex;
        params.toEmptySlot = true;
      } else if (target.container === drag.container) {
        // 拖到同容器栏位空白处：整组移动到末尾空位，单个/拆分生成新格。
        params.toEmptySlot = true;
      }

      if (drag.mode === 'split' && drag.sourceCount > 1) {
        const defaultQty = Math.max(1, Math.floor(drag.sourceCount / 2));
        if (!engine.canMoveItem({ ...params, count: defaultQty })) {
          engine.dispatch({ ...params, count: defaultQty });
          render();
          return;
        }
        const itemName = getItemDisplayName(reg, engine.store.getState(), drag.itemId);
        openSplitPrompt({
          reg,
          itemName,
          max: drag.sourceCount,
          x: ev.clientX,
          y: ev.clientY,
          pointerType: ev.pointerType,
          onConfirm: (qty) => {
            engine.dispatch({ ...params, count: qty });
            render();
          },
        });
        return;
      }
      const count = drag.mode === 'single' ? 1 : undefined;
      engine.dispatch(count === undefined ? params : { ...params, count });
      render();
    };

    window.addEventListener('pointerup', (ev) => finishDrag(ev, false), { signal, capture: true });
    window.addEventListener('pointercancel', (ev) => finishDrag(ev, true), { signal, capture: true });
    window.addEventListener('blur', cleanupActive, { signal });
    document.addEventListener(
      'contextmenu',
      (ev) => {
        if (
          active ||
          (pending && pending.isRightButton) ||
          performance.now() < suppressContextUntil
        ) {
          ev.preventDefault();
          ev.stopPropagation();
        }
      },
      { signal, capture: true },
    );
    document.addEventListener(
      'click',
      (ev) => {
        if (performance.now() < suppressClickUntil) {
          const target = ev.target as HTMLElement | null;
          suppressClickUntil = 0;
          if (target?.closest('.split-qty-bar, .drag-mode-switch')) return;
          ev.preventDefault();
          ev.stopImmediatePropagation();
        }
      },
      { signal, capture: true },
    );

    render();
  });
}

/** 构建以物易物弹窗内容：顶部持有材料汇总 + 2 列货架卡片（商品为主角，代价与按钮同行） */
export function buildBarterView(engine: GameEngine): { summaryText: string; cardsHtml: string } {
  const reg = engine.reg;
  const s = engine.store.getState();
  const trades = EngineClass.BARTER_TRADES as ReadonlyArray<{
    id: string;
    costItem: string;
    costCount: number;
    gainItem: string;
    gainCount: number;
    limitFlag?: string;
    noteKey?: string;
  }>;

  const doubled = isLinaBarterCostDoubled(s);

  const summaryText =
    reg.t('equipment.ui.barter_holdings') +
    [...new Set(trades.map((t) => t.costItem))]
      .map((id) => `${reg.t(reg.items.get(id).nameKey)} ${s.inventory[id] ?? 0}`)
      .join(' · ');

  const cardsHtml = trades
    .map((t) => {
      const costCount = t.costCount * (doubled ? 2 : 1);
      const costName = reg.t(reg.items.get(t.costItem).nameKey);
      const gainDef = reg.items.get(t.gainItem);
      const gainName = reg.t(gainDef.nameKey);
      const gainDesc = reg.t(gainDef.descKey);
      const soldOut = !!t.limitFlag && s.player.flags[t.limitFlag] === true;
      const have = s.inventory[t.costItem] ?? 0;
      const enough = have >= costCount;
      const gainRarity = itemRarityOf(engine, s, t.gainItem);
      const limitTag = t.limitFlag
        ? `<span class="barter-limit-tag">[${escapeHtml(soldOut ? reg.t('equipment.ui.barter_sold_out') : reg.t('equipment.ui.barter_limit_once'))}]</span>`
        : '';
      const btnLabel = soldOut
        ? reg.t('equipment.ui.barter_btn_done')
        : enough
          ? reg.t('equipment.ui.barter_btn_ok')
          : reg.t('equipment.ui.barter_btn_short');
      return `<article class="barter-card${soldOut ? ' is-sold-out' : ''}" ${rarityAttr(gainRarity)} data-trade-id="${escapeHtml(t.id)}">
        <div class="barter-card-body">
          <div class="barter-card-head">
            <span class="barter-gain-name">${escapeHtml(gainName)}${limitTag}</span>
            <span class="barter-gain-count">×${t.gainCount}</span>
          </div>
          <div class="barter-card-desc">${renderInlineRichHtml(reg, gainDesc, false)}</div>
          ${t.noteKey ? `<div class="barter-card-note">${renderInlineRichHtml(reg, reg.t(t.noteKey), false)}</div>` : ''}
        </div>
        <div class="barter-card-foot">
          <span class="barter-cost${enough ? ' is-enough' : ' is-short'}">${escapeHtml(costName)} <span class="barter-cost-have">${have}</span>/${costCount}</span>
          <button type="button" class="barter-swap-btn" data-trade-id="${escapeHtml(t.id)}" ${enough && !soldOut ? '' : 'disabled'}>${escapeHtml(btnLabel)}</button>
        </div>
      </article>`;
    })
    .join('');

  return { summaryText, cardsHtml };
}



/** 赠送礼物弹窗：列出背包中可赠送物品，选择后按当前区域与状态枚举可选对象 */
export function openGiftModal(host: ModalHost, engine: GameEngine): void {
  host.openModal((body, close) => {
    const reg = engine.reg;
    let selectedItemId: string | null = null;

    const render = () => {
      const s = engine.store.getState();

      if (selectedItemId) {
        const item = reg.items.tryGet(selectedItemId);
        if (!item || (s.inventory[selectedItemId] ?? 0) <= 0) {
          selectedItemId = null;
        } else {
          const itemName = getItemDisplayName(reg, s, selectedItemId);
          const itemDesc = getItemDisplayDesc(reg, s, selectedItemId);
          const targets = getEnumerableGiftTargets(s, reg, item);
          const targetRows =
            targets
              .map(
                (t) => `<button type="button" class="gift-target-btn" data-gift-target="${escapeHtml(t.npcId)}">
                  <span class="gift-target-name">${escapeHtml(t.name)}</span>
                </button>`,
              )
              .join('') || `<div class="storage-empty">${escapeHtml(reg.t('equipment.gift.no_targets'))}</div>`;

          body.innerHTML = `
            <div class="modal-head">
              <h2>${escapeHtml(reg.t('equipment.gift.select_target'))}</h2>
              <button type="button" class="link-btn" data-back="1">${escapeHtml(reg.t('equipment.gift.back'))}</button>
            </div>
            <div class="gift-picked-item">
              <div class="gift-row-name">${escapeHtml(itemName)}</div>
              ${itemDesc ? `<p class="gift-row-desc">${escapeHtml(itemDesc)}</p>` : ''}
            </div>
            <div class="gift-target-list">${targetRows}</div>`;

          body.querySelector('[data-back]')?.addEventListener('click', () => {
            selectedItemId = null;
            render();
          });
          body.querySelectorAll<HTMLButtonElement>('[data-gift-target]').forEach((btn) => {
            btn.addEventListener('click', () => {
              const targetNpcId = btn.dataset.giftTarget!;
              engine.dispatch({ type: 'GIVE_GIFT', itemId: selectedItemId!, targetNpcId });
              close();
            });
          });
          return;
        }
      }

      const entries = Object.entries(s.inventory ?? {})
        .filter(([, n]) => n > 0)
        .filter(([id]) => isGiftableItem(reg.items.tryGet(id)))
        .sort(([a], [b]) => a.localeCompare(b));

      const rows = entries
        .map(([id, n]) => {
          const item = reg.items.get(id);
          const name = getItemDisplayName(reg, s, id);
          const desc = getItemDisplayDesc(reg, s, id);
          const rarity = itemRarityOf(engine, s, id);
          const targets = getEnumerableGiftTargets(s, reg, item);
          return `<div class="gift-row" ${rarityAttr(rarity)} data-item-id="${escapeHtml(id)}">
            <div class="gift-row-text">
              <div class="gift-row-head">
                <span class="gift-row-name">${escapeHtml(name)}</span>
                <span class="storage-count">×${n}</span>
              </div>
              ${desc ? `<p class="gift-row-desc">${escapeHtml(desc)}</p>` : ''}
            </div>
            <button type="button" class="choice-row gift-give-btn" data-gift-item="${escapeHtml(id)}" ${targets.length > 0 ? '' : 'disabled'}>
              <span class="choice-label">${escapeHtml(reg.t('equipment.gift.give'))}</span>
            </button>
          </div>`;
        })
        .join('') || `<div class="storage-empty">${escapeHtml(reg.t('equipment.gift.empty'))}</div>`;

      body.innerHTML = `
        <div class="modal-head">
          <h2>${escapeHtml(reg.t('equipment.gift.title'))}</h2>
          <button type="button" class="link-btn" data-close="1">${escapeHtml(reg.t('ui.menu.close'))}</button>
        </div>
        <div class="gift-list">${rows}</div>`;

      body.querySelector('[data-close]')?.addEventListener('click', close);
      body.querySelectorAll<HTMLButtonElement>('.gift-give-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          selectedItemId = btn.dataset.giftItem!;
          render();
        });
      });
    };
    render();
  });
}

/** 公告栏弹窗（由大厅原生选项触发，不常驻额外面板） */
export function openBulletinModal(host: ModalHost, engine: GameEngine): void {
  host.openModal((body, close) => {
    const render = () => {
      refreshNpcDynamic(engine);
      const s = engine.store.getState();
      const notes = s.npcDynamic.bulletinNotes ?? [];
      const listHtml = notes
        .map((n) => {
          const costTxt =
            n.kind === 'barter' && n.costItem && n.gainItem
              ? `${engine.reg.t(engine.reg.items.get(n.costItem).nameKey)} ${s.inventory[n.costItem] ?? 0}/${n.costCount} → ${engine.reg.t(engine.reg.items.get(n.gainItem).nameKey)} ×${n.gainCount}`
              : '';
          const canTrade =
            n.kind === 'barter' &&
            !n.done &&
            n.costItem &&
            (s.inventory[n.costItem] ?? 0) >= (n.costCount ?? 1);
          return `<div class="hc-note-card">
            <div class="hc-note-text">${renderInlineRichHtml(engine.reg, n.text)}</div>
            ${
              costTxt
                ? `<div class="hc-note-foot">
              <span class="hc-note-cost">${escapeHtml(costTxt)}</span>
              <button type="button" class="hc-btn is-small" data-bn-id="${escapeHtml(n.id)}" ${canTrade ? '' : 'disabled'}>${n.done ? '已换过' : canTrade ? '去交换' : '材料不足'}</button>
            </div>`
                : ''
            }
          </div>`;
        })
        .join('');
      body.innerHTML = `
        <div class="modal-head">
          <h2>${escapeHtml(engine.reg.t('expansion.hall.board_title'))}</h2>
          <button type="button" class="link-btn" data-close="1">关闭</button>
        </div>
        <p class="hc-note-muted">${escapeHtml(hallStatusLine(engine))}</p>
        <div class="hc-notes">${listHtml || '<p class="hc-note-muted">暂无新纸条。</p>'}</div>
      `;
      body.querySelector('[data-close]')?.addEventListener('click', close);
      body.querySelectorAll<HTMLButtonElement>('[data-bn-id]').forEach((b) => {
        b.addEventListener('click', () => {
          acceptBulletinNote(engine, b.dataset.bnId!);
          render();
        });
      });
    };
    render();
  });
}

/** 容器满格时的溢出保留/替换弹窗（复刻储物箱平铺网格） */
export function openOverflowLootModal(modals: ModalHost, engine: GameEngine): void {
  const reg = engine.reg;
  if ((engine.store.getState().pendingLoot ?? []).length === 0) return;

  modals.openModal((body, close) => {
    body.classList.add('storage-modal');
    let selectedPendingId: string | null = engine.store.getState().pendingLoot?.[0]?.itemId ?? null;

    const itemCard = (
      container: 'pending' | 'inventory' | 'bag',
      itemId: string,
      count: number,
      isSelected = false,
      locked = false,
    ): string => {
      const name = getItemDisplayName(reg, engine.store.getState(), itemId);
      const rarity = itemRarityOf(engine, engine.store.getState(), itemId);
      return `<button type="button" class="storage-item-card${isSelected ? ' is-selected' : ''}" ${rarityAttr(rarity)} data-ov-container="${container}" data-ov-item="${escapeHtml(itemId)}" ${locked ? 'disabled' : ''}>
        <span class="storage-item-name">${escapeHtml(name)}</span>
        <span class="storage-item-count">×${count}</span>
      </button>`;
    };

    const emptyCell = (container: 'inventory' | 'bag'): string =>
      `<button type="button" class="storage-empty-cell" data-ov-empty="${container}" aria-label="${escapeHtml(reg.t('buff.storage.empty'))}"></button>`;

    const render = () => {
      const s = engine.store.getState();
      const pending = s.pendingLoot ?? [];
      if (pending.length === 0) {
        close();
        return;
      }
      if (!selectedPendingId || !pending.some((p) => p.itemId === selectedPendingId)) {
        selectedPendingId = pending[0].itemId;
      }
      const bagEquipped = isNoahBagEquipped(s);
      const bagName = getItemDisplayName(reg, s, NOAH_BAG_ITEM_ID);
      const pendingHtml = pending
        .map((st) => itemCard('pending', st.itemId, st.count, st.itemId === selectedPendingId))
        .join('');
      const invHtml = getMainPackSlots(s)
        .map((slot) => {
          if (slot.kind === 'empty') return emptyCell('inventory');
          if (slot.kind === 'ghost') return itemCard('inventory', slot.itemId!, slot.count ?? 1, false, true);
          if (slot.kind === 'bag') return itemCard('inventory', slot.itemId!, slot.count ?? 1, false, true);
          return itemCard('inventory', slot.itemId!, slot.count ?? 1, false, false);
        })
        .join('');
      const bagStacks = getEffectiveBagStacks(s);
      const bagHtml = bagEquipped
        ? Array.from({ length: Math.max(6, bagStacks.length) }, (_, idx) => {
            const st = bagStacks[idx];
            return st ? itemCard('bag', st.itemId, st.count) : emptyCell('bag');
          }).join('')
        : '';

      body.innerHTML = `
        <div class="modal-head">
          <h2>${escapeHtml(reg.t('ui.hud.overflow_title'))}</h2>
          <div class="modal-head-actions">
            <button type="button" class="storage-batch-btn" data-ov-discard="1">${escapeHtml(reg.t('ui.hud.overflow_discard_all'))}</button>
            <button type="button" class="link-btn" data-close="1">${escapeHtml(reg.t('buff.storage.close'))}</button>
          </div>
        </div>
        <p class="hc-note-muted">${escapeHtml(reg.t('ui.hud.overflow_hint'))}</p>
        <div class="storage-columns">
          <div class="storage-col">
            <div class="storage-col-head">
              <h3 class="storage-col-title">${escapeHtml(reg.t('ui.hud.overflow_pending'))}</h3>
              <span class="storage-col-count">${pending.length}</span>
            </div>
            <div class="storage-grid">${pendingHtml}</div>
          </div>
          <div class="storage-col">
            <div class="storage-col-head">
              <h3 class="storage-col-title">${escapeHtml(reg.t('buff.storage.bag'))}</h3>
              <span class="storage-col-count">${escapeHtml(reg.t('ui.hud.pack_slots', { used: mainPackUsedSlots(s), total: 8 }))}</span>
            </div>
            <div class="storage-grid">${invHtml}</div>
          </div>
          ${
            bagEquipped
              ? `<div class="storage-col">
                  <div class="storage-col-head">
                    <h3 class="storage-col-title">${escapeHtml(bagName)}</h3>
                    <span class="storage-col-count">${escapeHtml(reg.t('ui.hud.pack_slots', { used: bagContentsUsed(s), total: 6 }))}</span>
                  </div>
                  <div class="storage-grid">${bagHtml}</div>
                </div>`
              : ''
          }
        </div>
      `;

      body.querySelector('[data-close]')?.addEventListener('click', close);
      body.querySelector('[data-ov-discard]')?.addEventListener('click', () => {
        engine.dispatch({ type: 'DISCARD_PENDING_LOOT' });
        close();
      });
      body.querySelectorAll<HTMLButtonElement>('[data-ov-container="pending"]').forEach((btn) => {
        btn.addEventListener('click', () => {
          selectedPendingId = btn.dataset.ovItem!;
          render();
        });
      });
      body.querySelectorAll<HTMLButtonElement>('[data-ov-empty]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (!selectedPendingId) return;
          const to = btn.dataset.ovEmpty as 'inventory' | 'bag';
          engine.dispatch({ type: 'TAKE_PENDING_LOOT', itemId: selectedPendingId, to });
          render();
        });
      });
      body.querySelectorAll<HTMLButtonElement>('[data-ov-container="inventory"], [data-ov-container="bag"]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (!selectedPendingId) return;
          const to = btn.dataset.ovContainer as 'inventory' | 'bag';
          const swapItemId = btn.dataset.ovItem!;
          engine.dispatch({ type: 'TAKE_PENDING_LOOT', itemId: selectedPendingId, to, swapItemId });
          render();
        });
      });
    };

    render();
  });
}
