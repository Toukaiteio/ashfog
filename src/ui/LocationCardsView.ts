import type { GameEngine } from '../core/GameEngine';
import { DORM_OUTSKIRTS_CARDS } from '../core/exploration/cards';
import { getTideInfo } from '../core/exploration/tide';
import { iconMarkup } from './icons';
import { renderInlineRichHtml } from './richInlineHtml';

/**
 * 地点卡片探索面板：在宿舍楼外围等卡片探索区域顶部原位渲染。
 * - 区域状态栏：区域名 + 当前灰雾浓度 + 时段名称 + 探索度（含极细探索度条）+ 探索完成后的「一键采集」按钮
 * - 大尺寸扁平卡片：左侧 ICONS[icon]，右侧标题与状态标签
 *   未靠近 浅灰虚线框 / 待处理 实线框 / 已清空 暗灰折叠至底部
 */
export class LocationCardsView {
  private root: HTMLElement | null = null;
  private lastSig = '';
  private revealCardId: string | null = null;

  constructor(private readonly engine: GameEngine) {
    this.engine.bus.on('CARD_REVEALED', ({ cardId }) => {
      this.revealCardId = cardId;
    });
    this.engine.bus.on('COMBAT_ENDED', () => {
      this.lastSig = '';
    });
  }

  mount(parent: HTMLElement): void {
    if (this.root && this.root.isConnected) return;
    const el = document.createElement('div');
    el.id = 'location-cards-view';
    el.className = 'location-cards-view';
    // 插在 #log-box 之后、#decision-zone 之前
    const decisionZone = document.getElementById('decision-zone');
    if (decisionZone?.parentElement) {
      decisionZone.parentElement.insertBefore(el, decisionZone);
    } else {
      parent.appendChild(el);
    }
    this.root = el;
    this.lastSig = '';
  }

  unmount(): void {
    this.root?.remove();
    this.root = null;
    this.lastSig = '';
  }

  render(): void {
    if (!this.root) return;
    if (this.engine.store.getState().combat) {
      this.root.hidden = true;
      return;
    }
    this.root.hidden = false;
    this.engine.cardEngine.ensureInitialized();
    const reg = this.engine.reg;
    const s = this.engine.store.getState();
    const exp = s.regionIntel.dorm_outskirts?.exploration ?? 0;
    const complete = this.engine.cardEngine.isComplete();
    const list = this.engine.cardEngine.listForRegion('dorm_outskirts');
    const sig = JSON.stringify([
      exp,
      complete,
      list.map(({ def, prog }) => `${def.id}:${prog.status}:${prog.expanded}`),
      s.stats.aether ?? 0,
      s.inventory.wooden_stick ?? 0,
      (s.learnedSpells ?? []).join(','),
      this.engine.store.getState().time,
    ]);
    if (sig === this.lastSig) return;
    this.lastSig = sig;

    const tide = getTideInfo(s.time);
    const tideLabel = reg.t(tide.nameKey);
    const baseFogKey = tide.phase === 'night' ? 'explore.intel.fog_mid' : tide.phase === 'noon' ? 'explore.intel.fog_low' : 'explore.intel.fog_low';
    const statusLabel = (st: string) =>
      st === 'cleared'
        ? reg.t('explore.cards.status_cleared')
        : st === 'active'
          ? reg.t('explore.cards.status_active')
          : reg.t('explore.cards.status_unvisited');

    const cardsHtml = list
      .map(({ def, prog }) => {
        const stCls = prog.status === 'cleared' ? 'is-cleared' : prog.status === 'active' ? 'is-active' : 'is-unvisited';
        const isNew = def.id === this.revealCardId;
        const choicesHtml =
          prog.expanded && prog.status !== 'cleared'
            ? `<div class="lcard-choices">${def.choices
                .map((c) => {
                  const gate = this.engine.cardEngine.choiceAllowed(c);
                  const tagIcon = gate.ok ? '' : iconMarkup('lock');
                  const tagsHtml = (c.tags ?? [])
                    .map((t) => `<span class="lcard-tag is-${t.kind}">${escapeHtml(reg.t(t.textKey))}</span>`)
                    .join('');
                  return `<button type="button" class="lcard-choice" data-card-choice="${escapeAttr(c.id)}" data-card-id="${escapeAttr(def.id)}" ${gate.ok ? '' : 'disabled'}>
                    <span class="lcard-choice-label">${escapeHtml(reg.t(c.labelKey))}</span>
                    <span class="lcard-risk">${tagIcon}${tagsHtml}</span>
                  </button>`;
                })
                .join('')}</div>`
            : '';

        return `<article class="location-card ${stCls}${isNew ? ' is-new-reveal' : ''}" data-card-id="${escapeAttr(def.id)}" data-status="${prog.status}">
          <button type="button" class="lcard-head" data-toggle-card="${escapeAttr(def.id)}" ${prog.status === 'cleared' ? 'disabled' : ''}>
            <span class="lcard-icon">${iconMarkup(def.icon)}</span>
            <span class="lcard-info">
              <span class="lcard-title">${escapeHtml(reg.t(def.titleKey))}</span>
            </span>
            <span class="lcard-status">${prog.status === 'cleared' ? iconMarkup('check') : ''}<span>${escapeHtml(statusLabel(prog.status))}</span></span>
          </button>
          ${prog.expanded || prog.status === 'cleared' ? `<p class="lcard-desc">${renderInlineRichHtml(reg, reg.t(def.descKey))}</p>` : ''}
          ${choicesHtml}
        </article>`;
      })
      .join('');

    this.root.innerHTML = `
      <div class="region-status-bar">
        <div class="rsb-row">
          <span class="rsb-name">${escapeHtml(reg.t('explore.map.dorm_outskirts'))}</span>
          <span class="rsb-meta">${escapeHtml(reg.t(baseFogKey))} · ${escapeHtml(tideLabel)} · ${escapeHtml(reg.t('explore.intel.label_explore'))} ${exp}%</span>
        </div>
        <div class="rsb-track"><div class="rsb-fill" style="width:${exp}%"></div></div>
        ${complete ? `<div class="rsb-actions">
          <button type="button" class="rsb-collect-btn" data-collect-region="1">${iconMarkup('check')}<span>${escapeHtml(reg.t('explore.card_choices.one_key_collect'))}</span></button>
        </div>` : ''}
      </div>
      <div class="location-card-list">${cardsHtml}</div>
    `;

    this.revealCardId = null;

    this.root.querySelectorAll<HTMLElement>('[data-toggle-card]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.toggleCard!;
        const wasExpanded = this.engine.cardEngine.listForRegion('dorm_outskirts').find((x) => x.def.id === id)?.prog.expanded;
        this.engine.dispatch({ type: 'TOGGLE_CARD', cardId: id });
        if (!wasExpanded) this.engine.bus.emit('CARD_TOGGLED', { cardId: id });
        this.render();
      });
    });
    this.root.querySelectorAll<HTMLElement>('[data-card-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cardId = btn.dataset.cardId!;
        const choiceId = btn.dataset.cardChoice!;
        this.engine.dispatch({ type: 'CHOOSE_CARD', cardId, choiceId });
        this.lastSig = '';
        this.render();
      });
    });
    this.root.querySelector('[data-collect-region]')?.addEventListener('click', () => {
      this.engine.dispatch({ type: 'COLLECT_REGION' });
      this.lastSig = '';
      this.render();
    });
    void DORM_OUTSKIRTS_CARDS;
  }
}

function escapeAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeHtml(s: string): string {
  return escapeAttr(s);
}
