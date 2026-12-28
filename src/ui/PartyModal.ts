import type { GameEngine } from '../core/GameEngine';
import {
  PARTY_CANDIDATE_IDS,
  getAwakePartyCount,
  getComaPartyCount,
  getExtraConsumptionModifiers,
  getPartyCandidateInfo,
  hasMagicSupportBuff,
  hasMaidNoahBuff,
} from '../core/party';
import type { ModalHost } from './Modals';
import { escapeHtml } from './Modals';

/**
 * 队伍编辑弹窗：遵循项目统一的冷雾扁平几何语言
 * （#1B1F24 实底、单菱形分隔线、统一关闭按钮、无圆角无左侧色条、反色交互态）。
 */
export function openPartyModal(host: ModalHost, engine: GameEngine): void {
  host.openModal((body, close) => {
    body.classList.add('party-modal-sheet');

    const render = () => {
      const s = engine.store.getState();
      const awakeCount = getAwakePartyCount(s);
      const comaCount = getComaPartyCount(s);
      const magicOn = hasMagicSupportBuff(s);
      const maidOn = hasMaidNoahBuff(s);
      const extraMods = getExtraConsumptionModifiers(comaCount);

      const effectRows: string[] = [];
      if (magicOn) {
        effectRows.push(
          `<div class="party-effect-item is-good">
            <span class="party-effect-name">魔法支援</span>
            <span class="party-effect-desc">魔力消耗 -25%；每轮新探索 4 项独立 25% 概率（食物/营养 +5、水分/营养 +5、魔力 +5、污染 -2）</span>
          </div>`,
        );
      }
      if (maidOn) {
        effectRows.push(
          `<div class="party-effect-item is-good">
            <span class="party-effect-name">女仆诺亚</span>
            <span class="party-effect-desc">食物/水分/营养消耗 -25%、魔力消耗 -15%；每轮新探索必触发（魔力 +5、污染 -2）</span>
          </div>`,
        );
      }
      if (comaCount > 0) {
        effectRows.push(
          `<div class="party-effect-item is-bad">
            <span class="party-effect-name">额外消耗 ×${comaCount}</span>
            <span class="party-effect-desc">污染增长 +${Math.round(extraMods.corruptionGrowthDelta * 100)}%、食物/水分/营养消耗 +${Math.round(extraMods.survivalCostDelta * 100)}%、污染影响 +${Math.round(extraMods.corruptionImpactDelta * 100)}%</span>
          </div>`,
        );
      }

      const memberRows = PARTY_CANDIDATE_IDS.map((id) => {
        const info = getPartyCandidateInfo(s, engine.reg, id);
        if (!info) return '';
        const tagsHtml = info.effectTags
          .map(
            (t) =>
              `<span class="party-tag${t.includes('额外消耗') || t.includes('无增益') ? ' is-bad' : ' is-good'}">${escapeHtml(t)}</span>`,
          )
          .join('');
        const actionHtml = info.lockedInParty
          ? `<span class="party-action-static">暂不可移出</span>`
          : info.canToggle
            ? `<button type="button" class="party-toggle-btn${info.inParty ? ' is-active' : ''}" data-party-toggle="${escapeHtml(info.npcId)}">${info.inParty ? '移出队伍' : '编入队伍'}</button>`
            : `<span class="party-action-static">${escapeHtml(info.lockReason ?? '不可入队')}</span>`;

        return `<div class="party-row${info.inParty ? ' is-in-party' : ''}${info.canToggle ? '' : ' is-disabled'}">
          <div class="party-row-main">
            <div class="party-row-head">
              <span class="party-row-name">${escapeHtml(info.name)}</span>
              <span class="party-row-status">${escapeHtml(info.statusText)}</span>
            </div>
            ${tagsHtml ? `<div class="party-row-tags">${tagsHtml}</div>` : ''}
          </div>
          <div class="party-row-action">${actionHtml}</div>
        </div>`;
      }).join('');

      body.innerHTML = `
        <div class="party-head">
          <h2 class="party-title">探索编队</h2>
          <div class="party-head-right">
            <span class="party-summary">清醒 ${awakeCount} · 昏迷 ${comaCount}</span>
            <button type="button" class="modal-close-btn" data-close="1" aria-label="关闭"></button>
          </div>
        </div>
        <div class="party-body">
          <div class="party-list">${memberRows}</div>
          ${
            effectRows.length > 0
              ? `<div class="party-effects">
                  <div class="party-sub-head">当前队伍效果</div>
                  ${effectRows.join('')}
                </div>`
              : `<p class="party-empty-effects">当前无队伍增益或减益。</p>`
          }
        </div>
      `;

      body.querySelector('[data-close]')?.addEventListener('click', close);
      body.querySelectorAll<HTMLButtonElement>('[data-party-toggle]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const npcId = btn.dataset.partyToggle!;
          engine.dispatch({ type: 'TOGGLE_PARTY_MEMBER', npcId });
          render();
        });
      });
    };

    render();
  });
}
