import type { GameEngine } from '../core/GameEngine';
import type { Command, EquipSlot, GameState, ItemContainerId, ItemRarity, PartyPocketContainerId } from '../core/types';
import {
  EQUIP_SLOTS,
  NOAH_BAG_ITEM_ID,
  NOAH_BAG_SLOTS,
  getEffectiveEquipStats,
  getItemDisplayDesc,
  getItemDisplayName,
  getItemDisplayRarity,
  isEquippedBroken,
  isNoahBagEquipped,
  mainPackUsedSlots,
} from '../core/equipment';
import { getEffectiveBagStacks, getEffectiveInventoryStacks } from '../core/itemStacks';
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
import { formatWeight } from '../core/numeric';
import { escapeHtml } from './Modals';
import {
  applyDragGhostLabel,
  bindDragModeDelegation,
  captureDragPointer,
  dragGhostLabel,
  releaseDragPointer,
  resolveDragMode,
  type DragMode,
} from './dragControls';
import { openSplitPrompt } from './splitPrompt';

export interface PackSlotDescriptor {
  kind: 'item' | 'bag' | 'ghost' | 'empty';
  itemId?: string;
  count?: number;
  /** bag 卡片上的「内含 N 件」 */
  innerCount?: number;
  /** 该格在主背包堆叠布局中的索引（虚化占位与空格无） */
  stackIndex?: number;
}

/** 主随身背包 8 格展示描述：按堆叠布局顺序展示（支持同物品多格拆分与未装备包虚化占位） */
export function getMainPackSlots(state: GameState): PackSlotDescriptor[] {
  const stacks = getEffectiveInventoryStacks(state);
  const bagStacks = getEffectiveBagStacks(state);
  const slots: PackSlotDescriptor[] = [];
  for (let stackIndex = 0; stackIndex < stacks.length; stackIndex++) {
    const st = stacks[stackIndex];
    if (st.itemId === NOAH_BAG_ITEM_ID) {
      const inner = bagStacks.length;
      slots.push({ kind: 'bag', itemId: st.itemId, count: st.count, innerCount: inner, stackIndex });
      if (inner >= 1) {
        for (const g of bagStacks.slice(0, inner - 1)) {
          slots.push({ kind: 'ghost', itemId: g.itemId, count: g.count });
        }
      }
    } else {
      slots.push({ kind: 'item', itemId: st.itemId, count: st.count, stackIndex });
    }
  }
  while (slots.length < 8) slots.push({ kind: 'empty' });
  return slots;
}

export function rarityAttr(rarity: ItemRarity): string {
  return `data-rarity="${rarity}"`;
}

export function itemRarityOf(engine: GameEngine, state: GameState, itemId: string): ItemRarity {
  const item = engine.reg.items.tryGet(itemId);
  if (!item) return 'common';
  return getItemDisplayRarity(itemId, state, item);
}

export function itemStatsText(engine: GameEngine, itemId: string): string {
  const item = engine.reg.items.tryGet(itemId);
  const stats = item?.stats;
  if (!stats) return '';
  const reg = engine.reg;
  const parts: string[] = [];
  if (stats.defense !== undefined && stats.defense > 0) parts.push(reg.t('equipment.ui.stats_defense', { value: stats.defense }));
  if (stats.attack !== undefined && stats.attack > 0) parts.push(reg.t('equipment.ui.stats_attack', { value: stats.attack }));
  if (stats.antiCorruptionRate !== undefined && stats.antiCorruptionRate > 0) {
    parts.push(reg.t('equipment.ui.stats_anti_corruption', { value: Math.round(stats.antiCorruptionRate * 100) }));
  }
  if (stats.corruptionGrowthModifier !== undefined && stats.corruptionGrowthModifier !== 0) {
    parts.push(reg.t('equipment.ui.stats_corruption_growth', { value: Math.round(stats.corruptionGrowthModifier * 100) }));
  }
  if (stats.corruptionImpactModifier !== undefined && stats.corruptionImpactModifier !== 0) {
    parts.push(reg.t('equipment.ui.stats_corruption_impact', { value: Math.round(stats.corruptionImpactModifier * 100) }));
  }
  if (stats.manaRegenPerMinute !== undefined && stats.manaRegenPerMinute > 0) {
    parts.push(reg.t('equipment.ui.stats_mana_regen', { value: stats.manaRegenPerMinute }));
  }
  if (stats.extraSlots !== undefined && stats.extraSlots > 0) parts.push(reg.t('equipment.ui.stats_extra_slots', { value: stats.extraSlots }));
  if (stats.innerWeightReduction !== undefined && stats.innerWeightReduction > 0) {
    parts.push(reg.t('equipment.ui.stats_weight_reduction', { value: Math.round(stats.innerWeightReduction * 100) }));
  }
  return parts.join(' · ');
}

/** 7 格装备面板：已穿戴槽位排前（左侧槽位标签 + 物品名），整行即耐久进度条（--dur 控制填充宽度，破损转锈色）；空槽位折叠为一行 */
export function renderEquipmentGridHtml(engine: GameEngine): string {
  const reg = engine.reg;
  const state = engine.store.getState();
  const rows: string[] = [];
  const empty: EquipSlot[] = [];
  for (const slot of EQUIP_SLOTS) {
    const entry = state.equipment?.[slot];
    if (!entry) {
      empty.push(slot);
      continue;
    }
    const item = reg.items.tryGet(entry.itemId);
    const name = getItemDisplayName(reg, state, entry.itemId);
    const rarity = getItemDisplayRarity(entry.itemId, state, item ?? { rarity: 'common' } as never);
    const broken = isEquippedBroken(entry);
    const pct = Math.max(0, Math.min(100, Math.round((entry.durability / Math.max(1, entry.maxDurability)) * 100)));
    rows.push(`<div class="equip-slot" data-slot="${slot}" data-item-id="${escapeHtml(entry.itemId)}" ${rarityAttr(rarity)}${broken ? ' data-broken="1"' : ''} style="--dur:${pct}%" tabindex="0">
      <span class="equip-slot-label">${escapeHtml(reg.t(`equipment.slot.${slot}`))}</span>
      <div class="equip-slot-body">
        <div class="equip-slot-top">
          <span class="equip-slot-name">${escapeHtml(name)}</span>
          <span class="equip-slot-meta">
            <button type="button" class="equip-action-btn" data-unequip-slot="${slot}">${escapeHtml(reg.t('equipment.ui.unequip'))}</button>
          </span>
        </div>
      </div>
    </div>`);
  }
  const emptyRow = empty.length
    ? `<div class="equip-empties"><span class="equip-empties-label">${escapeHtml(reg.t('equipment.ui.empty_slots'))}</span>${empty
        .map(
          (slot, index) =>
            `${index > 0 ? '<span class="equip-empties-sep">·</span>' : ''}<div class="equip-slot is-empty" data-slot="${slot}"><span class="equip-slot-empty-name">${escapeHtml(reg.t(`equipment.slot.${slot}`))}</span></div>`,
        )
        .join('')}</div>`
    : '';
  return rows.join('') + emptyRow;
}

function renderBagSectionHtml(
  engine: GameEngine,
  state: GameState,
  title: string,
  container: ItemContainerId,
  stacks: ReadonlyArray<{ itemId: string; count: number }>,
  capacity: number,
  legacy = false,
): string {
  const reg = engine.reg;
  const used = stacks.length;
  const actionTo: ItemContainerId = legacy ? 'inventory' : 'storage';
  const actionLabel = legacy ? reg.t('equipment.ui.bag_from_storage') : reg.t('equipment.ui.bag_to_storage');
  const cells: string[] = stacks.map((st, stackIndex) => {
    const itemId = st.itemId;
    const count = st.count;
    const name = getItemDisplayName(reg, state, itemId);
    const rarity = itemRarityOf(engine, state, itemId);
    return `<div class="bag-slot" ${rarityAttr(rarity)} data-item-id="${escapeHtml(itemId)}" data-stack-index="${stackIndex}" tabindex="0">
      <div class="bag-slot-top">
        <span class="bag-slot-name">${escapeHtml(name)}</span>
      </div>
      <div class="bag-slot-foot">
        <span class="bag-slot-actions">
          <button type="button" class="bag-mini-btn" data-bag-move="${escapeHtml(itemId)}" data-from="${escapeHtml(container)}" data-to="${actionTo}" data-from-stack="${stackIndex}">${escapeHtml(actionLabel)}</button>
        </span>
        <span class="bag-slot-count">×${count}</span>
      </div>
    </div>`;
  });
  for (let i = stacks.length; i < capacity; i++) {
    cells.push('<div class="bag-slot is-empty" aria-hidden="true"></div>');
  }
  return `<div class="bag-ext-section" data-container="${escapeHtml(container)}"><div class="bag-ext-head"><h2 class="col-caption">${escapeHtml(title)}</h2><span class="sec-rule"></span><span class="pack-capacity">${escapeHtml(reg.t('ui.hud.pack_slots', { used, total: capacity }))}</span></div><div class="bag-ext-grid" data-container="${escapeHtml(container)}">${cells.join('')}</div></div>`;
}

/** 任务物品隐藏无限容器 UI：放在背包下方，仅存放无通用用途的纯任务物品，每多一件自动增加一格；空时返回空串 */
export function renderQuestItemsSectionHtml(engine: GameEngine): string {
  const reg = engine.reg;
  const state = engine.store.getState();
  const entries = Object.entries(state.questItems ?? {}).filter(([, count]) => count > 0);
  if (entries.length === 0) return '';
  const cells = entries
    .map(([itemId, count]) => {
      const name = getItemDisplayName(reg, state, itemId);
      const rarity = itemRarityOf(engine, state, itemId);
      return `<div class="bag-slot is-quest" ${rarityAttr(rarity)} data-item-id="${escapeHtml(itemId)}" data-quest-item="1" tabindex="0">
        <div class="bag-slot-top">
          <span class="bag-slot-name">${escapeHtml(name)}</span>
        </div>
        <div class="bag-slot-foot">
          <span class="bag-slot-count">×${count}</span>
        </div>
      </div>`;
    })
    .join('');
  return `<div class="bag-ext-section" data-container="questItems"><div class="bag-ext-head"><h2 class="col-caption">${escapeHtml(reg.t('ui.hud.quest_items_title'))}</h2><span class="sec-rule"></span><span class="pack-capacity">${entries.length}</span></div><div class="bag-ext-grid">${cells}</div></div>`;
}

/** 背包拓展区：已装备的诺亚的包、当前同行角色的随身口袋，以及永久离场后箱满未能存入的余物 */
export function renderBagExtensionHtml(engine: GameEngine): string {
  const reg = engine.reg;
  const state = engine.store.getState();
  const sections: string[] = [];

  if (isNoahBagEquipped(state)) {
    const bagName = getItemDisplayName(reg, state, NOAH_BAG_ITEM_ID);
    sections.push(
      renderBagSectionHtml(engine, state, bagName, 'bag', getEffectiveBagStacks(state), NOAH_BAG_SLOTS),
    );
  }
  for (const entry of getActivePartyPocketEntries(state)) {
    const name = reg.npcs.tryGet(entry.npcId)?.name ?? entry.npcId;
    sections.push(
      renderBagSectionHtml(
        engine,
        state,
        reg.t('equipment.ui.party_pocket_title', { name }),
        partyPocketContainerId(entry.npcId),
        entry.stacks,
        PARTY_POCKET_SLOTS,
      ),
    );
  }
  for (const entry of getLegacyPartyPocketEntries(state)) {
    const name = reg.npcs.tryGet(entry.npcId)?.name ?? entry.npcId;
    sections.push(
      renderBagSectionHtml(
        engine,
        state,
        reg.t('equipment.ui.party_pocket_legacy_title', { name }),
        partyPocketContainerId(entry.npcId),
        entry.stacks,
        PARTY_POCKET_SLOTS,
        true,
      ),
    );
  }
  return sections.join('');
}

/** 移动端/通用主背包 8 格 HTML（含稀有度 1px 框、未装备包体与虚化占位） */
export function renderMainPackGridHtml(engine: GameEngine): string {
  const reg = engine.reg;
  const state = engine.store.getState();
  const slots = getMainPackSlots(state);
  return slots
    .map((slot) => {
      if (slot.kind === 'empty') return '<div class="pack-slot is-empty" aria-hidden="true"></div>';
      if (slot.kind === 'ghost') {
        const itemId = slot.itemId!;
        const name = getItemDisplayName(reg, state, itemId);
        const rarity = itemRarityOf(engine, state, itemId);
        return `<div class="pack-slot is-ghost" ${rarityAttr(rarity)} data-ghost="1">
          <div class="pack-slot-top">
            <span class="pack-slot-name">${escapeHtml(name)}</span>
          </div>
          <div class="pack-slot-bottom"><span class="pack-ghost-badge">${escapeHtml(reg.t('equipment.ui.bag_occupied_badge'))}</span><span class="pack-slot-count">×${slot.count ?? 1}</span></div>
        </div>`;
      }
      if (slot.kind === 'bag') {
        const rarity = itemRarityOf(engine, state, NOAH_BAG_ITEM_ID);
        const name = getItemDisplayName(reg, state, NOAH_BAG_ITEM_ID);
        return `<div class="pack-slot is-bag" ${rarityAttr(rarity)} data-item-id="${NOAH_BAG_ITEM_ID}" data-bag-card="1" tabindex="0">
          <div class="pack-slot-top">
            <span class="pack-slot-name">${escapeHtml(name)}</span>
          </div>
          <div class="pack-slot-bottom">
            <span class="pack-bag-hint">${escapeHtml(reg.t('equipment.ui.bag_unequipped_hint', { count: slot.innerCount ?? 0 }))}</span>
            <button type="button" class="pack-bag-equip-btn" data-equip-item="${NOAH_BAG_ITEM_ID}">${escapeHtml(reg.t('equipment.ui.equip'))}</button>
          </div>
        </div>`;
      }
      const itemId = slot.itemId!;
      const count = slot.count ?? 1;
      const item = reg.items.tryGet(itemId);
      const name = getItemDisplayName(reg, state, itemId);
      const rarity = itemRarityOf(engine, state, itemId);
      const isEquipment = item?.category === 'equipment';
      const usable = !isEquipment && ((!!item?.useEffects && item.useEffects.length > 0) || !!item?.inspectAction);
      const inner = `<span class="pack-slot-top"><span class="pack-slot-name">${escapeHtml(name)}</span></span><span class="pack-slot-bottom"><span class="pack-slot-count">×${count}</span></span>`;
      const stackAttr = `data-stack-index="${slot.stackIndex ?? ''}"`;
      if (isEquipment) {
        return `<button type="button" class="pack-slot is-usable is-equip" ${rarityAttr(rarity)} data-item-id="${escapeHtml(itemId)}" ${stackAttr} data-equip-item="${escapeHtml(itemId)}">${inner}</button>`;
      }
      if (usable) {
        return `<button type="button" class="pack-slot is-usable" ${rarityAttr(rarity)} data-item-id="${escapeHtml(itemId)}" ${stackAttr}>${inner}</button>`;
      }
      return `<div class="pack-slot" ${rarityAttr(rarity)} data-item-id="${escapeHtml(itemId)}" ${stackAttr} tabindex="0">${inner}</div>`;
    })
    .join('');
}

const MARQUEE_SPEED_PX_PER_SEC = 26;
const MARQUEE_PAUSE_MS = 900;
const marqueeStates = new WeakMap<HTMLElement, { dir: 1 | -1; pauseUntil: number; max: number; pos: number }>();

/** 装备名超出容器时以可读速度自动左右往返滚动（到两端短暂停留后反向），减弱动效时静止 */
function startEquipmentNameMarquee(root: HTMLElement): void {
  let last = performance.now();
  const tick = (now: number) => {
    const dt = Math.min(64, Math.max(0, now - last));
    last = now;
    const motionOff =
      document.documentElement.dataset.motion === 'off' ||
      (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
    const names = root.querySelectorAll<HTMLElement>('.equip-slot-name, .pack-slot-name, .bag-slot-name');
    for (const el of names) {
      const max = el.scrollWidth - el.clientWidth;
      const slotEl = el.closest<HTMLElement>('.equip-slot, .pack-slot, .bag-slot');
      const active = !!slotEl && (slotEl.matches(':hover') || slotEl.matches(':focus-within') || slotEl.matches(':focus'));
      if (motionOff || !active || el.clientWidth <= 0 || max <= 1) {
        if (el.scrollLeft !== 0) el.scrollLeft = 0;
        marqueeStates.delete(el);
        continue;
      }
      let st = marqueeStates.get(el);
      if (!st || st.max !== max) {
        st = { dir: 1, pauseUntil: now + 350, max, pos: 0 };
        marqueeStates.set(el, st);
      }
      if (now < st.pauseUntil) continue;
      st.pos += st.dir * MARQUEE_SPEED_PX_PER_SEC * (dt / 1000);
      if (st.pos >= max) {
        st.pos = max;
        st.dir = -1;
        st.pauseUntil = now + MARQUEE_PAUSE_MS;
      } else if (st.pos <= 0) {
        st.pos = 0;
        st.dir = 1;
        st.pauseUntil = now + MARQUEE_PAUSE_MS;
      }
      el.scrollLeft = Math.round(st.pos);
    }
    if (root.isConnected) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

type BagDragKind = 'bag' | 'main' | PartyPocketContainerId;

function getHudContainerStacks(state: GameState, kind: BagDragKind) {
  if (kind === 'main') return getEffectiveInventoryStacks(state);
  if (kind === 'bag') return getEffectiveBagStacks(state);
  const npcId = partyPocketNpcId(kind);
  return npcId ? getPartyPocketStacks(state, npcId) : [];
}

interface PendingBagDrag {
  pointerId: number;
  startX: number;
  startY: number;
  el: HTMLElement;
  itemId: string;
  kind: BagDragKind;
  stackIndex: number;
  sourceCount: number;
  mode: DragMode;
  isRightButton: boolean;
}

interface HudDropTarget {
  container: ItemContainerId;
  /** 目标容器用于高亮的网格/拓展区元素 */
  highlight: HTMLElement;
  /** 拖到已有堆叠格时为目标堆叠索引 */
  stackIndex?: number;
  /** 拖到具体空格（主背包/包内/口袋空格子） */
  specificEmpty: boolean;
}

interface ActiveBagDrag extends PendingBagDrag {
  offsetX: number;
  offsetY: number;
  ghost: HTMLElement;
  dropTargetEl: HTMLElement | null;
  dropTarget: HudDropTarget | null;
}

let dragEngine: GameEngine | null = null;
let dragDocBound = false;
let pendingBagDrag: PendingBagDrag | null = null;
let activeBagDrag: ActiveBagDrag | null = null;
let suppressBagClickUntil = 0;
let suppressBagContextUntil = 0;

function isVisibleElement(el: Element | null): boolean {
  return !!el && (el as HTMLElement).getClientRects().length > 0;
}

function resolveHudDropTarget(x: number, y: number): HudDropTarget | null {
  const under = document.elementFromPoint(x, y) as HTMLElement | null;
  if (!under) return null;
  if (under.closest('.modal-sheet, .modal-backdrop, .split-qty-bar')) return null;

  const bagGrid =
    under.closest<HTMLElement>('.bag-ext-grid[data-container]') ??
    under
      .closest<HTMLElement>('.bag-ext-section[data-container]')
      ?.querySelector<HTMLElement>('.bag-ext-grid[data-container]') ??
    null;
  if (bagGrid && isVisibleElement(bagGrid)) {
    const container = bagGrid.dataset.container as ItemContainerId;
    if (isPartyPocketContainer(container)) {
      const npcId = partyPocketNpcId(container);
      if (!npcId || !dragEngine || !canUsePartyPocketAsTarget(dragEngine.store.getState(), npcId)) {
        return null;
      }
    }
    const slot = under.closest<HTMLElement>('.bag-slot');
    if (slot && bagGrid.contains(slot)) {
      if (slot.dataset.itemId && slot.dataset.stackIndex !== undefined) {
        return { container, highlight: bagGrid, stackIndex: Number(slot.dataset.stackIndex), specificEmpty: false };
      }
      if (slot.classList.contains('is-empty')) {
        return { container, highlight: bagGrid, specificEmpty: true };
      }
    }
    return { container, highlight: bagGrid, specificEmpty: false };
  }

  const packGrid = under.closest<HTMLElement>('.pack-grid');
  if (packGrid && !packGrid.classList.contains('bag-ext-grid') && isVisibleElement(packGrid)) {
    const slot = under.closest<HTMLElement>('.pack-slot');
    if (slot && packGrid.contains(slot)) {
      if (slot.dataset.itemId && slot.dataset.stackIndex !== undefined) {
        return {
          container: 'inventory',
          highlight: packGrid,
          stackIndex: Number(slot.dataset.stackIndex),
          specificEmpty: false,
        };
      }
      if (slot.classList.contains('is-empty')) {
        return { container: 'inventory', highlight: packGrid, specificEmpty: true };
      }
    }
    return { container: 'inventory', highlight: packGrid, specificEmpty: false };
  }
  return null;
}

function clearBagDropTarget(drag: ActiveBagDrag): void {
  if (drag.dropTargetEl) {
    drag.dropTargetEl.classList.remove('is-drop-target');
    drag.dropTargetEl = null;
  }
  drag.dropTarget = null;
}

function cleanupActiveBagDrag(): void {
  if (!activeBagDrag) {
    if (pendingBagDrag) releaseDragPointer(pendingBagDrag.el, pendingBagDrag.pointerId);
    pendingBagDrag = null;
    return;
  }
  releaseDragPointer(activeBagDrag.el, activeBagDrag.pointerId);
  clearBagDropTarget(activeBagDrag);
  activeBagDrag.ghost.remove();
  activeBagDrag.el.classList.remove('pack-drag-source');
  document.body.classList.remove('is-dragging-pack-item');
  activeBagDrag = null;
  pendingBagDrag = null;
}

/** 主背包 ↔ 诺亚的包 / 同行角色随身口袋及同容器拆分拖拽：支持整组 / 单个 / 拆分与修饰键 */
function ensureBagDragDelegation(engine: GameEngine): void {
  dragEngine = engine;
  bindDragModeDelegation();
  if (dragDocBound || typeof document === 'undefined') return;
  dragDocBound = true;

  document.addEventListener('pointerdown', (ev) => {
    if (!dragEngine) return;
    if (ev.button !== 0 && ev.button !== 2) return;
    const target = ev.target as HTMLElement | null;
    if (!target) return;
    if (target.closest('.modal-sheet, .modal-backdrop, .split-qty-bar')) return;
    // 嵌套功能按钮（存入 / 装备等）不触发拖拽；主背包格本身可能是 button.pack-slot，需要允许
    const innerBtn = target.closest('button');
    if (innerBtn && !innerBtn.classList.contains('pack-slot')) return;

    const bagSlot = target.closest<HTMLElement>('.bag-slot[data-item-id][data-stack-index]');
    const packSlot = target.closest<HTMLElement>('.pack-slot[data-item-id][data-stack-index]');
    const sourceEl = bagSlot ?? packSlot;
    if (!sourceEl || !isVisibleElement(sourceEl)) return;
    if (packSlot && (packSlot.classList.contains('is-bag') || packSlot.classList.contains('is-ghost'))) return;

    let kind: BagDragKind;
    if (bagSlot) {
      const grid = bagSlot.closest<HTMLElement>('.bag-ext-grid[data-container]');
      const container = grid?.dataset.container as ItemContainerId | undefined;
      if (!container) return;
      kind = isPartyPocketContainer(container) ? container : 'bag';
    } else {
      kind = 'main';
    }
    const stackIndex = Number(sourceEl.dataset.stackIndex);
    const state = dragEngine.store.getState();
    const stacks = getHudContainerStacks(state, kind);
    const st = stacks[stackIndex];
    if (!st || st.itemId !== sourceEl.dataset.itemId) return;
    pendingBagDrag = {
      pointerId: ev.pointerId,
      startX: ev.clientX,
      startY: ev.clientY,
      el: sourceEl,
      itemId: st.itemId,
      kind,
      stackIndex,
      sourceCount: st.count,
      mode: resolveDragMode(ev),
      isRightButton: ev.button === 2,
    };
  });

  document.addEventListener('pointermove', (ev) => {
    if (pendingBagDrag && !activeBagDrag && ev.pointerId === pendingBagDrag.pointerId) {
      if (Math.hypot(ev.clientX - pendingBagDrag.startX, ev.clientY - pendingBagDrag.startY) < 8) return;
      const sourceEl = pendingBagDrag.el;
      const rect = sourceEl.getBoundingClientRect();
      const ghost = sourceEl.cloneNode(true) as HTMLElement;
      ghost.classList.remove('pack-drag-source', 'is-drop-target');
      ghost.classList.add('pack-drag-ghost');
      ghost.removeAttribute('tabindex');
      ghost.style.width = `${Math.round(rect.width)}px`;
      ghost.style.height = `${Math.round(rect.height)}px`;
      ghost.style.left = `${Math.round(ev.clientX - (pendingBagDrag.startX - rect.left))}px`;
      ghost.style.top = `${Math.round(ev.clientY - (pendingBagDrag.startY - rect.top))}px`;
      if (dragEngine) {
        applyDragGhostLabel(ghost, dragGhostLabel(pendingBagDrag.mode, pendingBagDrag.sourceCount, dragEngine.reg));
      }
      document.body.appendChild(ghost);
      sourceEl.classList.add('pack-drag-source');
      document.body.classList.add('is-dragging-pack-item');
      if (pendingBagDrag.isRightButton) suppressBagContextUntil = performance.now() + 1000;
      activeBagDrag = {
        ...pendingBagDrag,
        offsetX: pendingBagDrag.startX - rect.left,
        offsetY: pendingBagDrag.startY - rect.top,
        ghost,
        dropTargetEl: null,
        dropTarget: null,
      };
      captureDragPointer(activeBagDrag.el, ev.pointerId);
      ev.preventDefault();
    }
    if (!activeBagDrag || ev.pointerId !== activeBagDrag.pointerId) return;
    activeBagDrag.ghost.style.left = `${Math.round(ev.clientX - activeBagDrag.offsetX)}px`;
    activeBagDrag.ghost.style.top = `${Math.round(ev.clientY - activeBagDrag.offsetY)}px`;
    const nextTarget = resolveHudDropTarget(ev.clientX, ev.clientY);
    const nextEl = nextTarget?.highlight ?? null;
    if (nextEl !== activeBagDrag.dropTargetEl) {
      if (activeBagDrag.dropTargetEl) activeBagDrag.dropTargetEl.classList.remove('is-drop-target');
      activeBagDrag.dropTargetEl = nextEl;
      nextEl?.classList.add('is-drop-target');
    }
    activeBagDrag.dropTarget = nextTarget;
    ev.preventDefault();
  }, { passive: false });

  const finishPointer = (ev: PointerEvent, cancelled: boolean): void => {
    if (!pendingBagDrag && !activeBagDrag) return;
    const pointerId = activeBagDrag?.pointerId ?? pendingBagDrag?.pointerId;
    if (ev.pointerId !== pointerId) return;
    if (!activeBagDrag) {
      if (pendingBagDrag) releaseDragPointer(pendingBagDrag.el, pendingBagDrag.pointerId);
      pendingBagDrag = null;
      return;
    }
    const drag = activeBagDrag;
    pendingBagDrag = null;
    activeBagDrag = null;
    releaseDragPointer(drag.el, drag.pointerId);
    suppressBagClickUntil = performance.now() + 300;
    if (drag.isRightButton) suppressBagContextUntil = performance.now() + 300;
    const target = cancelled ? null : resolveHudDropTarget(ev.clientX, ev.clientY);
    clearBagDropTarget(drag);
    drag.ghost.remove();
    drag.el.classList.remove('pack-drag-source');
    document.body.classList.remove('is-dragging-pack-item');
    if (!target || !dragEngine) return;

    const fromContainer: ItemContainerId = drag.kind === 'main' ? 'inventory' : drag.kind;
    // 拖回原格自身取消；同容器空白区域改为移动到末尾空位。
    if (target.container === fromContainer && target.stackIndex === drag.stackIndex) return;

    const params: Extract<Command, { type: 'MOVE_ITEM' }> = {
      type: 'MOVE_ITEM',
      itemId: drag.itemId,
      from: fromContainer,
      to: target.container,
      fromStack: drag.stackIndex,
    };
    if (target.stackIndex !== undefined) params.targetStack = target.stackIndex;
    else if (target.specificEmpty || target.container === fromContainer) params.toEmptySlot = true;

    const engineNow = dragEngine;
    if (drag.mode === 'split' && drag.sourceCount > 1) {
      const defaultQty = Math.max(1, Math.floor(drag.sourceCount / 2));
      if (!engineNow.canMoveItem({ ...params, count: defaultQty })) {
        engineNow.dispatch({ ...params, count: defaultQty });
        return;
      }
      const itemName = getItemDisplayName(engineNow.reg, engineNow.store.getState(), drag.itemId);
      openSplitPrompt({
        reg: engineNow.reg,
        itemName,
        max: drag.sourceCount,
        x: ev.clientX,
        y: ev.clientY,
        pointerType: ev.pointerType,
        onConfirm: (qty) => {
          engineNow.dispatch({ ...params, count: qty });
        },
      });
      return;
    }
    const count = drag.mode === 'single' ? 1 : undefined;
    engineNow.dispatch(count === undefined ? params : { ...params, count });
  };
  window.addEventListener('pointerup', (ev) => finishPointer(ev, false), true);
  window.addEventListener('pointercancel', (ev) => finishPointer(ev, true), true);
  window.addEventListener('blur', cleanupActiveBagDrag);

  document.addEventListener(
    'contextmenu',
    (ev) => {
      if (
        activeBagDrag ||
        (pendingBagDrag && pendingBagDrag.isRightButton) ||
        performance.now() < suppressBagContextUntil
      ) {
        ev.preventDefault();
        ev.stopPropagation();
      }
    },
    true,
  );

  // 拖拽松手后的补充 click 直接吞掉，避免误触发物品使用/穿戴（拆分数量条内的点击除外）
  document.addEventListener('click', (ev) => {
    if (performance.now() < suppressBagClickUntil) {
      const target = ev.target as HTMLElement | null;
      suppressBagClickUntil = 0;
      if (target?.closest('.split-qty-bar, .drag-mode-switch')) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
    }
  }, true);
}

const boundRoots = new WeakSet<HTMLElement>();

/** 为装备/包内转移按钮绑定事件委托（同一根节点只绑定一次） */
export function bindEquipmentDelegation(root: HTMLElement, engine: GameEngine): void {
  if (boundRoots.has(root)) return;
  boundRoots.add(root);
  ensureBagDragDelegation(engine);
  startEquipmentNameMarquee(root);

  // 触屏轻点装备槽时聚焦该组件，从而启动名称往返滚动
  root.addEventListener('pointerdown', (ev) => {
    if (ev.pointerType !== 'touch' && ev.pointerType !== 'pen') return;
    const target = ev.target as HTMLElement | null;
    const slotEl = target?.closest<HTMLElement>('.equip-slot, .pack-slot, .bag-slot');
    if (slotEl && !slotEl.contains(document.activeElement) && !target?.closest('button')) {
      slotEl.focus({ preventScroll: true });
    }
  });

  root.addEventListener('click', (ev) => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;
    const unequip = target.closest<HTMLElement>('[data-unequip-slot]');
    if (unequip) {
      ev.preventDefault();
      ev.stopPropagation();
      engine.dispatch({ type: 'UNEQUIP_ITEM', slot: unequip.dataset.unequipSlot as EquipSlot });
      return;
    }
    const move = target.closest<HTMLElement>('[data-bag-move]');
    if (move) {
      ev.preventDefault();
      ev.stopPropagation();
      const moveCmd: Extract<Command, { type: 'MOVE_ITEM' }> = {
        type: 'MOVE_ITEM',
        itemId: move.dataset.bagMove!,
        from: move.dataset.from as ItemContainerId,
        to: move.dataset.to as ItemContainerId,
      };
      if (move.dataset.fromStack !== undefined) moveCmd.fromStack = Number(move.dataset.fromStack);
      engine.dispatch(moveCmd);
      return;
    }
    const equip = target.closest<HTMLElement>('[data-equip-item]');
    if (equip) {
      ev.preventDefault();
      ev.stopPropagation();
      engine.dispatch({ type: 'EQUIP_ITEM', itemId: equip.dataset.equipItem! });
    }
  });
}

export function packUsedText(engine: GameEngine): string {
  const state = engine.store.getState();
  return engine.reg.t('ui.hud.pack_slots', { used: mainPackUsedSlots(state), total: 8 });
}

export interface ItemEffectSummary {
  text: string;
  polarity: 'good' | 'bad' | 'neutral';
}

/** 从物品 useEffects 自动推导使用后的属性变化（跳过 set 类和零变化） */
export function itemUseEffectsList(engine: GameEngine, itemId: string): ItemEffectSummary[] {
  const reg = engine.reg;
  const item = reg.items.tryGet(itemId);
  if (!item?.useEffects?.length) return [];
  const list: ItemEffectSummary[] = [];
  for (const e of item.useEffects) {
    if (e.type !== 'modifyStat' || e.set !== undefined || !e.delta) continue;
    const def = reg.stats.tryGet(e.target);
    const name = def ? reg.t(def.nameKey) : e.target;
    const text =
      e.delta > 0
        ? reg.t('ui.badge.stat_up', { name, delta: e.delta })
        : reg.t('ui.badge.stat_down', { name, delta: e.delta });
    const polarity: 'good' | 'bad' | 'neutral' = def
      ? (e.delta > 0) === (def.polarity === 'positive')
        ? 'good'
        : 'bad'
      : 'neutral';
    list.push({ text, polarity });
  }
  return list;
}

export function describeItemForTooltip(engine: GameEngine, itemId: string): {
  name: string;
  desc: string;
  rarity: ItemRarity;
  weight: string;
  stats: string;
  kind: string;
  useEffects: ItemEffectSummary[];
} {
  const state = engine.store.getState();
  const reg = engine.reg;
  const item = reg.items.tryGet(itemId);
  const rarity = itemRarityOf(engine, state, itemId);
  return {
    name: getItemDisplayName(reg, state, itemId),
    desc: getItemDisplayDesc(reg, state, itemId),
    rarity,
    weight: item ? reg.t('ui.hud.item_weight', { weight: formatWeight(item.weight) }) : '',
    stats: itemStatsText(engine, itemId),
    kind: item?.kindKey ? reg.t(item.kindKey) : '',
    useEffects: itemUseEffectsList(engine, itemId),
  };
}

export { getEffectiveEquipStats };
