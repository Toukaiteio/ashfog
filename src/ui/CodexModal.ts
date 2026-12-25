import type { ContentRegistry } from '../core/Registry';
import type { GameEngine } from '../core/GameEngine';
import type { GlossaryEntry, GlossaryType } from '../core/glossary';
import { getUnlockedStages, resolveGlossaryNpcRuntime } from '../core/glossary';
import type { ModalHost } from './Modals';
import { escapeHtml } from './Modals';

type FilterKey = 'all' | 'npc' | 'loc' | 'term' | 'item';

const TYPE_COLOR_VAR: Record<GlossaryType, string> = {
  loc: 'var(--rt-color-loc)',
  npc: 'var(--rt-color-npc)',
  term: 'var(--rt-color-term)',
  item: 'var(--rt-color-item)',
};

/**
 * JRPG 分阶段图鉴（Codex）弹窗：
 * - 列表按首次解锁时间排序，左侧 2px 类型色条，未读条目右侧显示「新」（11px 暖沙金），无红点
 * - 顶部筛选：全部 / 人物 / 地点 / 概念 / 物品（激活态纯色反白）
 * - PC 双栏（左列表右详情）；移动端列表 ↔ 详情原地切换（带「返回列表」）
 * - 查看某条目立即 dispatch MARK_CODEX_READ 清除其 unread
 */
export function openCodexModal(
  host: ModalHost,
  engine: GameEngine,
  reg: ContentRegistry,
  initialEntryId?: string,
  onClose?: () => void,
): void {
  host.openModal((body, close) => {
    const modal = body;
    modal.classList.add('codex-modal-sheet');
    modal.parentElement?.classList.add('codex-modal-backdrop');

    const isMobile = window.matchMedia?.('(max-width: 767px)').matches ?? false;

    // 记录本次会话打开图鉴时未读词条的最新追加阶段：用暖沙金细边标出「新解锁的段落」，再次打开已读词条不带
    const highlightStageByEntry = new Map<string, string>();
    for (const [id, prog] of Object.entries(engine.store.getState().codex?.entries ?? {})) {
      if (prog.unread && prog.unlockedStages.length > 0) {
        highlightStageByEntry.set(id, prog.unlockedStages[prog.unlockedStages.length - 1]);
      }
    }

    let filter: FilterKey = 'all';
    let selectedId: string | null = initialEntryId && reg.glossary.has(initialEntryId) ? initialEntryId : null;
    let mobileDetailOpen = !!(initialEntryId && selectedId);

    // 若初始词条存在但已被筛选排除（默认 all 不会），无需处理
    const pickFirstIfNeeded = (): void => {
      const items = filteredEntries();
      if (items.length === 0) {
        selectedId = null;
        return;
      }
      if (!selectedId || !items.some((e) => e.id === selectedId)) {
        selectedId = items[0].id;
      }
    };

    const filteredEntries = (): GlossaryEntry[] => {
      const codex = engine.store.getState().codex;
      const entries: Array<{ entry: GlossaryEntry; at: number; order: number }> = [];
      Object.entries(codex?.entries ?? {}).forEach(([id, prog], idx) => {
        const entry = reg.glossary.tryGet(id);
        if (!entry) return;
        if (filter !== 'all' && entry.type !== filter) return;
        entries.push({ entry, at: prog.unlockedAt, order: idx });
      });
      entries.sort((a, b) => a.at - b.at || a.order - b.order);
      return entries.map((x) => x.entry);
    };

    let rendering = false;
    const render = (): void => {
      if (rendering) return;
      rendering = true;
      try {
        renderInner();
      } finally {
        rendering = false;
      }
    };

    const renderInner = (): void => {
      pickFirstIfNeeded();

      // 若当前展示在详情区，清除该条目的未读状态
      if (selectedId && (!isMobile || mobileDetailOpen)) {
        const prog = engine.store.getState().codex?.entries[selectedId];
        if (prog?.unread) {
          engine.dispatch({ type: 'MARK_CODEX_READ', entryId: selectedId });
        }
      }

      const totalUnlocked = Object.keys(engine.store.getState().codex?.entries ?? {}).length;
      const items = filteredEntries();
      const activeEntry = selectedId ? reg.glossary.tryGet(selectedId) : undefined;

      const filters: Array<{ key: FilterKey; labelKey: string }> = [
        { key: 'all', labelKey: 'glossary.codex.filter_all' },
        { key: 'npc', labelKey: 'glossary.codex.filter_npc' },
        { key: 'loc', labelKey: 'glossary.codex.filter_loc' },
        { key: 'term', labelKey: 'glossary.codex.filter_term' },
        { key: 'item', labelKey: 'glossary.codex.filter_item' },
      ];
      const filterHtml = filters
        .map(
          (f) =>
            `<button type="button" class="codex-filter-btn${filter === f.key ? ' is-active' : ''}" data-filter="${f.key}">${escapeHtml(reg.t(f.labelKey))}</button>`,
        )
        .join('');

      const listHtml = items
        .map((entry) => {
          const prog = engine.store.getState().codex?.entries[entry.id];
          const title = reg.t(entry.titleKey);
          const typeLabel = reg.t(`glossary.type.${entry.type}`);
          const isSelected = entry.id === selectedId;
          const unread = prog?.unread;
          return `<button type="button" class="codex-list-item${isSelected ? ' is-active' : ''}" data-entry-id="${escapeHtml(entry.id)}" style="--codex-accent:${TYPE_COLOR_VAR[entry.type]}">
            <span class="codex-item-title">${escapeHtml(title)}</span>
            <span class="codex-item-right">
              <span class="codex-item-type">${escapeHtml(typeLabel)}</span>
              ${unread ? `<span class="codex-item-new">${escapeHtml(reg.t('glossary.codex.unread_tag'))}</span>` : ''}
            </span>
          </button>`;
        })
        .join('');

      const detailHtml = activeEntry ? renderDetailHtml(reg, engine, activeEntry, highlightStageByEntry.get(activeEntry.id)) : '';

      modal.innerHTML = `
        <div class="codex-head">
          <div class="codex-title-wrap">
            ${isMobile && mobileDetailOpen ? `<button type="button" class="codex-back-btn" data-codex-back="1">${escapeHtml(reg.t('glossary.codex.back'))}</button>` : ''}
            <h2 class="codex-title">${escapeHtml(reg.t('glossary.codex.title'))}</h2>
          </div>
          <div class="codex-head-right">
            ${unreadCountHtml(engine)}
            <button type="button" class="codex-close-btn" data-codex-close="1">${escapeHtml(reg.t('glossary.codex.close'))}</button>
          </div>
        </div>
        <div class="codex-filters">${filterHtml}</div>
        ${
          totalUnlocked === 0
            ? `<p class="codex-empty">${escapeHtml(reg.t('glossary.codex.empty'))}</p>`
            : `<div class="codex-body ${isMobile && mobileDetailOpen ? 'is-detail-open' : ''}">
                <aside class="codex-list">${listHtml || `<p class="codex-empty">${escapeHtml(reg.t('glossary.codex.empty'))}</p>`}</aside>
                <section class="codex-detail">${detailHtml}</section>
              </div>`
        }
      `;

      modal.querySelectorAll<HTMLElement>('[data-filter]').forEach((btn) => {
        btn.addEventListener('click', () => {
          filter = btn.dataset.filter as FilterKey;
          if (isMobile) mobileDetailOpen = false;
          selectedId = null;
          render();
        });
      });
      modal.querySelectorAll<HTMLElement>('.codex-list-item').forEach((el) => {
        el.addEventListener('click', () => {
          selectedId = el.dataset.entryId ?? null;
          if (isMobile) mobileDetailOpen = true;
          render();
        });
      });
      modal.querySelector('[data-codex-close]')?.addEventListener('click', () => close());
      modal.querySelector('[data-codex-back]')?.addEventListener('click', () => {
        mobileDetailOpen = false;
        render();
      });
    };

    // 外部 Esc 由 App.handleKeydown 关闭弹窗，此处监听 DOM 移除后释放订阅并回调
    const unsubStore = engine.store.subscribe(() => {
      // 避免在 render 内 dispatch MARK_CODEX_READ 时无限递归：只有非选中未读变化才重绘
      if (!modal.isConnected) {
        cleanup();
        return;
      }
      render();
    });

    const unsubUpdated = engine.bus.on('CODEX_UPDATED', () => {
      if (!modal.isConnected) {
        cleanup();
        return;
      }
      render();
    });

    let cleaned = false;
    function cleanup() {
      if (cleaned) return;
      cleaned = true;
      unsubStore();
      unsubUpdated();
      mo.disconnect();
      onClose?.();
    }

    const mo = new MutationObserver(() => {
      if (!modal.isConnected) cleanup();
    });
    mo.observe(document.body, { childList: true, subtree: true });

    // 防止 render() 中 MARK_CODEX_READ 引起重入：使用微任务标记或直接在 render 前记录签名
    render();
  });
}

function unreadCountHtml(engine: GameEngine): string {
  const count = Object.values(engine.store.getState().codex?.entries ?? {}).filter((e) => e.unread).length;
  if (count === 0) return '';
  return `<span class="codex-unread-count" title="">${count}</span>`;
}

function renderDetailHtml(reg: ContentRegistry, engine: GameEngine, entry: GlossaryEntry, highlightStageId?: string): string {
  const state = engine.store.getState();
  const title = reg.t(entry.titleKey);
  const typeLabel = reg.t(`glossary.type.${entry.type}`);
  const baseDesc = reg.t(entry.baseDescriptionKey);

  const npcMeta = entry.linkedNpcId ? reg.npcs.tryGet(entry.linkedNpcId) : undefined;
  const npcInfo = resolveGlossaryNpcRuntime(entry, state, npcMeta);
  const npcStatusHtml = npcInfo
    ? `<div class="codex-live-status"><span class="codex-live-label">${escapeHtml(reg.t('glossary.card.npc_status', { status: reg.t(npcInfo.statusKey) }))}</span><span class="codex-live-rel">${escapeHtml(reg.t(npcInfo.relationshipKey))}</span></div>`
    : '';

  const progress = state.codex?.entries[entry.id];
  const stages = getUnlockedStages(entry, progress);

  const stagesHtml = stages
    .map((st, idx) => {
      // 最后一个（最新追加）的段落左侧带 2px 暖沙金细边以示区分
      const latest = (highlightStageId ? st.id === highlightStageId : idx === stages.length - 1) ? ' is-latest' : '';
      return `<div class="codex-stage${latest}"><p>${escapeHtml(reg.t(st.textKey))}</p></div>`;
    })
    .join('');

  return `
    <div class="codex-detail-head" style="--codex-accent:${TYPE_COLOR_VAR[entry.type]}">
      <span class="codex-detail-title">${escapeHtml(title)}</span>
      <span class="codex-detail-type">${escapeHtml(typeLabel)}</span>
    </div>
    ${npcStatusHtml}
    <p class="codex-base-desc">${escapeHtml(baseDesc)}</p>
    <div class="codex-stages">${stagesHtml}</div>
  `;
}
