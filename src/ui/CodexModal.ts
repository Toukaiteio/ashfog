import type { ContentRegistry } from '../core/Registry';
import type { GameEngine } from '../core/GameEngine';
import type { GlossaryEntry, GlossaryType } from '../core/glossary';
import { getUnlockedStages, resolveGlossaryNpcRuntime } from '../core/glossary';
import type { ModalHost } from './Modals';
import { escapeHtml } from './Modals';
import { renderAttitudeMeterHtml, renderPartnershipHtml } from './attitudeView';
import { renderInlineRichHtml } from './richInlineHtml';
import { knownSpells, LORE_FRAGMENT_SETS, REGIONS_META } from '../core/systems/config';
import { spellMastery, spellMasteryDiscount } from '../core/systems/spellMastery';
import { payableSpellMp } from '../core/systems/progression';
import { analysisLevel, analysisProgress } from '../core/systems/npcEco';
import { TOAST_SHARDS_SVG } from './icons';

type FilterKey = 'all' | 'npc' | 'loc' | 'term' | 'item';
type MainTab = 'glossary' | 'spells' | 'analysis' | 'lore';

const TYPE_COLOR_VAR: Record<GlossaryType, string> = {
  loc: 'var(--rt-color-loc)',
  npc: 'var(--rt-color-npc)',
  term: 'var(--rt-color-term)',
  item: 'var(--rt-color-item)',
};

/**
 * JRPG 分阶段图鉴（Codex）弹窗：
 * 与存档管理/系统设置/词条悬停卡共享同一套冷雾扁平几何语言
 * （#1B1F24 实底、单菱形标题底线、内联主分类、无左边框条、反色选中行、详情右上 1:1 碎裂小方片）。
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

    // 记录本次会话打开图鉴时未读词条的最新追加阶段
    const highlightStageByEntry = new Map<string, string>();
    for (const [id, prog] of Object.entries(engine.store.getState().codex?.entries ?? {})) {
      if (prog.unread && prog.unlockedStages.length > 0) {
        highlightStageByEntry.set(id, prog.unlockedStages[prog.unlockedStages.length - 1]);
      }
    }

    let mainTab: MainTab = 'glossary';
    let filter: FilterKey = 'all';
    let selectedId: string | null = initialEntryId && reg.glossary.has(initialEntryId) ? initialEntryId : null;
    let mobileDetailOpen = !!(initialEntryId && selectedId);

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

    const renderMainTabsHtml = (): string => {
      const tabs: Array<{ id: MainTab; label: string }> = [
        { id: 'glossary', label: reg.t('glossary.codex.title') },
        { id: 'spells', label: '法术' },
        { id: 'analysis', label: '魔物解析' },
        { id: 'lore', label: '灾变残页' },
      ];
      return `<div class="codex-main-tabs" role="tablist">${tabs
        .map(
          (t) =>
            `<button type="button" role="tab" aria-selected="${mainTab === t.id}" class="codex-main-tab${mainTab === t.id ? ' is-active' : ''}" data-main-tab="${t.id}">${escapeHtml(t.label)}</button>`,
        )
        .join('')}</div>`;
    };

    const renderSpellsTabHtml = (): string => {
      const s = engine.store.getState();
      return `<div class="cx-tab-scroll cx-spellbook">
        ${knownSpells(s).map(spell => {
          const passive = spell.kind === 'passive';
          const cost = Number(payableSpellMp(s, spell.mpCost, spell.id).toFixed(2));
          return `<article class="cx-spell-entry">
            <div class="cx-spell-head"><h3>${escapeHtml(spell.name)}</h3><span>${passive ? '被动技巧' : spell.kind === 'utility' ? '生活法术' : '战斗法术'}</span></div>
            <p>${escapeHtml(spell.combatDesc)}</p>
            ${passive ? '<div class="cx-spell-meta">学会后自动生效</div>' : `<div class="cx-spell-meta"><span>当前耗魔 ${cost}</span><span>熟练度 ${Number(spellMastery(s, spell.id).toFixed(1))} / 100</span><span>熟练减耗 ${Math.round(spellMasteryDiscount(s, spell.id) * 100)}%</span></div>`}
          </article>`;
        }).join('')}
        <section class="cx-spell-notes"><h3>施法与熟练度</h3><p>法术学会即可使用。有效施放或在事件中成功使用后，熟练度增加 0.5；每 20 点减少 2% 耗魔，最多减少 10%。初始微光冲击熟练度为 60，新学法术从 0 开始。熟练度不限制法术的剧情用途，被动技巧不参与熟练度计算。</p></section>
        <section class="cx-spell-notes"><h3>成长与加点</h3><p>获得经验后提升等级，每级获得 1 点属性点。自由行动时可分配，每项上限 8 点。体魄提高近战伤害与减伤；魔力提高法术伤害与回魔；专注降低耗魔并增加魔物解析线索；灵巧缩短采集和施工耗时。</p></section>
        ${s.player.flags.academy_enrolled ? '<section class="cx-spell-notes"><h3>大学课程</h3><p>阶梯教室 13:00–14:30、校医室 09:00–10:30 可找在场教师上课。自习在自习室进行，每日最多学习三次；知识达到 60 可参加考核。课程不限制主线进度。</p></section>' : ''}
      </div>`;
    };

    const renderAnalysisTabHtml = (): string => {
      const s = engine.store.getState();
      const ENEMIES = [{ id: 'feral_dog', name: '雾蚀流浪犬' }];
      const cards = ENEMIES.map((e, idx) => {
        const entry = s.enemyAnalysis[e.id];
        const lv = analysisLevel(entry);
        const prog = analysisProgress(entry);
        const maxProg = 8;
        const pct = Math.max(0, Math.min(100, Math.round((prog / maxProg) * 100)));
        const lvLabels = ['未识', '初步', '摸透', '完全解析'];
        const accent = lv >= 3 ? '#CFA66B' : lv >= 1 ? '#7BA3B5' : '#7C858E';
        const rows: Array<{ k: string; v: string; unlocked: boolean }> = [
          {
            k: '生命与倾向',
            v: lv >= 1 ? '生命上限 32 · 低伏扑咬 / 狂暴蓄力' : '遭遇或观察一次后记录',
            unlocked: lv >= 1,
          },
          {
            k: '伤害与破绽',
            v: lv >= 2 ? '攻击 5~7（蓄力约 14~16） · 破绽格 2' : '解析度达到 Lv 2 后记录',
            unlocked: lv >= 2,
          },
          {
            k: '弱点笔记',
            v:
              lv >= 3
                ? '包铁短杖贴身挥击可将它击退拉开距离；微光冲击能打断蓄力并重置雾气计数；破绽归零后下回合撤退必成。对该敌人伤害 +12%。'
                : '解析度达到 Lv 3 后记录',
            unlocked: lv >= 3,
          },
        ];
        const num = String(idx + 1).padStart(2, '0');
        return `<article class="cx-dossier${lv >= 3 ? ' is-complete' : ''}" style="--cx-accent:${accent}">
          <div class="cx-dossier-head">
            <span class="cx-dossier-shards" aria-hidden="true">${TOAST_SHARDS_SVG}</span>
            <div class="cx-dossier-title-group">
              <span class="cx-dossier-eyebrow">档案 ${num}</span>
              <h3 class="cx-dossier-name">${escapeHtml(e.name)}</h3>
            </div>
            <div class="cx-dossier-lv">
              <span class="cx-dossier-lv-num">LV ${lv}</span>
              <span class="cx-dossier-lv-text">${lvLabels[lv]}</span>
            </div>
          </div>
          <div class="cx-dossier-body">
            <div class="cx-progress-row">
              <div class="cx-progress-track"><span style="width:${pct}%"></span></div>
              <span class="cx-progress-num">${prog} / ${maxProg}</span>
            </div>
            <div class="cx-stats">
              <div class="cx-stat"><span class="cx-stat-label">遭遇</span><span class="cx-stat-val">${entry?.encounters ?? 0}</span></div>
              <div class="cx-stat"><span class="cx-stat-label">击败</span><span class="cx-stat-val">${entry?.defeats ?? 0}</span></div>
              <div class="cx-stat"><span class="cx-stat-label">线索</span><span class="cx-stat-val">${entry?.clueCount ?? 0}</span></div>
            </div>
            <div class="cx-intel-list">
              ${rows
                .map(
                  (r) => `<div class="cx-intel-row${r.unlocked ? ' is-unlocked' : ''}">
                    <span class="cx-intel-key">${escapeHtml(r.k)}</span>
                    <span class="cx-intel-val">${escapeHtml(r.v)}</span>
                  </div>`,
                )
                .join('')}
            </div>
          </div>
        </article>`;
      }).join('');
      return `<div class="cx-tab-scroll">${cards}</div>`;
    };

    const renderLoreTabHtml = (): string => {
      const s = engine.store.getState();
      const unlocked = LORE_FRAGMENT_SETS
        .map((set) => {
          const have = set.fragmentIds.filter((f) => s.loreFragments.includes(f)).length;
          const total = set.fragmentIds.length;
          const done = Boolean(s.player.flags[`${set.discoveryId}_done`]);
          return { set, have, total, done };
        })
        .filter((x) => x.have > 0 || x.done);

      if (unlocked.length === 0) {
        return `<p class="codex-empty">尚未收集到灾变残页。</p>`;
      }

      const rows = unlocked
        .map(({ set, have, total, done }, idx) => {
          const ready = have >= total;
          const regionName = REGIONS_META.find((r) => r.id === set.targetRegionId)?.name ?? set.targetRegionId;
          const cardTitle =
            set.discoveryId === 'hidden_tower_record'
              ? '塔下坠落的旧记录'
              : set.discoveryId === 'hidden_sorting_corner'
                ? '反锁的分拣角'
                : '值班室暗格';
          const num = String(idx + 1).padStart(2, '0');
          const pips = Array.from(
            { length: total },
            (_, i) => `<span class="cx-pip${i < have ? ' is-lit' : ''}"></span>`,
          ).join('');
          const status = done
            ? '<span class="cx-lore-status is-done">已触发</span>'
            : ready
              ? '<span class="cx-lore-status is-ready">线索已齐</span>'
              : `<span class="cx-lore-count">${have} / ${total}</span>`;
          return `<div class="cx-lore-row${ready || done ? ' is-ready' : ''}">
            <span class="cx-lore-index">${num}</span>
            <div class="cx-lore-info">
              <span class="cx-lore-title">${escapeHtml(set.title)}</span>
              <span class="cx-lore-meta">${escapeHtml(regionName)} · 「${escapeHtml(cardTitle)}」</span>
            </div>
            <div class="cx-lore-progress">
              <span class="cx-pips" aria-hidden="true">${pips}</span>
              ${status}
            </div>
          </div>`;
        })
        .join('');
      return `<div class="cx-tab-scroll cx-lore-list">${rows}</div>`;
    };

    const renderInner = (): void => {
      pickFirstIfNeeded();

      if (mainTab === 'glossary' && selectedId && (!isMobile || mobileDetailOpen)) {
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
      const detailAccent = activeEntry ? TYPE_COLOR_VAR[activeEntry.type] : '#7BA3B5';

      modal.innerHTML = `
        <div class="codex-head">
          <div class="codex-title-wrap">
            ${mainTab === 'glossary' && isMobile && mobileDetailOpen ? `<button type="button" class="codex-back-btn" data-codex-back="1">${escapeHtml(reg.t('glossary.codex.back'))}</button>` : ''}
            ${renderMainTabsHtml()}
          </div>
          <div class="codex-head-right">
            <button type="button" class="modal-close-btn" data-codex-close="1" aria-label="${escapeHtml(reg.t('glossary.codex.close'))}">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square"><path d="M6 6l12 12M18 6L6 18"/></svg>
            </button>
          </div>
        </div>
        ${
          mainTab === 'spells'
            ? renderSpellsTabHtml()
            : mainTab === 'analysis'
            ? renderAnalysisTabHtml()
            : mainTab === 'lore'
              ? renderLoreTabHtml()
              : `<div class="codex-glossary-body">
                  ${
                    totalUnlocked === 0
                      ? `<div class="codex-filters">${filterHtml}</div><p class="codex-empty">${escapeHtml(reg.t('glossary.codex.empty'))}</p>`
                      : `<div class="codex-body ${isMobile && mobileDetailOpen ? 'is-detail-open' : ''}">
                          <div class="codex-filters">${filterHtml}</div>
                          <aside class="codex-list">${listHtml || `<p class="codex-empty">${escapeHtml(reg.t('glossary.codex.empty'))}</p>`}</aside>
                          <section class="codex-detail" style="--codex-accent:${detailAccent}">${detailHtml}</section>
                        </div>`
                  }
                </div>`
        }
      `;

      modal.querySelectorAll<HTMLButtonElement>('[data-main-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          mainTab = btn.dataset.mainTab as MainTab;
          render();
        });
      });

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

    const unsubStore = engine.store.subscribe(() => {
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

    render();
  });
}

function renderDetailHtml(reg: ContentRegistry, engine: GameEngine, entry: GlossaryEntry, highlightStageId?: string): string {
  const state = engine.store.getState();
  const title = reg.t(entry.titleKey);
  const typeLabel = reg.t(`glossary.type.${entry.type}`);
  const baseDesc = reg.t(entry.baseDescriptionKey);

  const npcMeta = entry.linkedNpcId ? reg.npcs.tryGet(entry.linkedNpcId) : undefined;
  const npcInfo = resolveGlossaryNpcRuntime(entry, state, npcMeta);
  const npcStatusHtml = npcInfo
    ? `<div class="codex-live-status"><span class="codex-live-label">${escapeHtml(reg.t('glossary.card.npc_status', { status: reg.t(npcInfo.statusKey) }))}</span></div>
       ${npcMeta?.noAttitude === true ? '' : `<div class="codex-attitude" data-field="npc-attitude">${renderAttitudeMeterHtml(reg, title, npcInfo.attitudeInfo)}${renderPartnershipHtml(reg, state, entry.linkedNpcId ?? '')}</div>`}`
    : '';

  const progress = state.codex?.entries[entry.id];
  const stages = getUnlockedStages(entry, progress);

  const stagesHtml = stages
    .map((st, idx) => {
      const latest = (highlightStageId ? st.id === highlightStageId : idx === stages.length - 1) ? ' is-latest' : '';
      return `<div class="codex-stage${latest}"><p>${renderInlineRichHtml(reg, reg.t(st.textKey), false)}</p></div>`;
    })
    .join('');

  return `
    <div class="codex-detail-head">
      <span class="codex-detail-shards" aria-hidden="true">${TOAST_SHARDS_SVG}</span>
      <span class="codex-detail-type">${escapeHtml(typeLabel)}</span>
      <span class="codex-detail-title">${escapeHtml(title)}</span>
    </div>
    <div class="codex-detail-content">
      ${npcStatusHtml}
      <p class="codex-base-desc">${renderInlineRichHtml(reg, baseDesc, false)}</p>
      ${stages.length > 0 ? `<div class="codex-stages">${stagesHtml}</div>` : ''}
    </div>
  `;
}
