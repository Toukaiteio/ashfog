import type { GameEngine } from '../core/GameEngine';
import { CRAFT_RECIPES, ARCHETYPE_SPELLS, isSpellUnlocked, REGIONS_META } from '../core/systems/config';
import { PortableCraftEngine, nutritionTier } from '../core/systems/portableCraft';
import { formatWeight } from '../core/numeric';
import type { ModalHost } from './Modals';
import { escapeHtml } from './Modals';

type CraftTab = 'disassemble' | 'repair' | 'alchemy' | 'spells';

const TAB_ORDER: CraftTab[] = ['disassemble', 'repair', 'alchemy', 'spells'];

const TAB_LABEL: Record<CraftTab, string> = {
  disassemble: '拆解',
  repair: '合成',
  alchemy: '烹饪',
  spells: '术式',
};

const ACTION_VERB: Record<'disassemble' | 'repair' | 'alchemy', string> = {
  disassemble: '拆解',
  repair: '合成',
  alchemy: '制作',
};

const TOOL_LABEL: Record<string, string> = {
  sewing_kit: '针线包',
  mortar: '药钵',
  burner: '铁炉',
  heater_furnace: '魔石暖炉',
};

const REASON_LABEL: Record<string, string> = {
  locked: '未解锁',
  tool: '缺工具',
  material: '缺材料',
  empty_slot: '未穿戴',
  max: '耐久已满',
};

/**
 * 制作弹窗：与存档管理/系统设置/图鉴共享同一套冷雾扁平几何语言
 * （#1B1F24 实底、内联顶栏切换、单菱形分隔线、统一几何关闭按钮、干净水平条目行）。
 */
export function openPortableCraftModal(host: ModalHost, engine: GameEngine): void {
  host.openModal((body, close) => {
    body.classList.add('craft-modal-sheet');
    const reg = engine.reg;
    const craft = new PortableCraftEngine(engine);
    let tab: CraftTab = 'disassemble';
    let notice: { text: string; tone: 'good' | 'warn' } | null = null;

    const renderRecipesHtml = (recipeTab: 'disassemble' | 'repair' | 'alchemy'): string => {
      const s = engine.store.getState();
      const recipes = craft.recipesForTab(recipeTab);
      if (recipes.length === 0) {
        return `<p class="craft-empty">暂时没有可用配方。</p>`;
      }
      return recipes
        .map((r) => {
          const gate = craft.canCraft(r);
          const inputs = r.inputs
            .map((i) => {
              const item = reg.items.tryGet(i.itemId);
              const name = item ? reg.t(item.nameKey) : i.itemId;
              const have = s.inventory[i.itemId] ?? 0;
              const cls = have >= i.count ? 'craft-mat is-ok' : 'craft-mat is-short';
              return `<span class="${cls}">${escapeHtml(name)} ${have}/${i.count}</span>`;
            })
            .join('');

          const outputs = r.outputs
            .map((o) => {
              const item = reg.items.tryGet(o.itemId);
              return item ? escapeHtml(reg.t(item.nameKey)) + (o.count > 1 ? ` ×${o.count}` : '') : '';
            })
            .filter(Boolean)
            .join('、');

          const toolList = r.portableToolReq ? (Array.isArray(r.portableToolReq) ? r.portableToolReq : [r.portableToolReq]) : [];
          const toolReq = toolList.length
            ? `<span class="craft-tool">需 ${escapeHtml(toolList.map((t) => TOOL_LABEL[t] ?? t).join(' / '))}</span>`
            : '';

          const weight = craft.disassembleWeightDelta(r);
          const weightTag = weight ? `<span class="craft-weight">${formatWeight(weight.before)} → ${formatWeight(weight.after)} kg</span>` : '';

          const verb = r.repairSlot ? '修补' : ACTION_VERB[recipeTab];
          const disabledLabel =
            gate.reason === 'tool' && toolList.length === 1
              ? `缺${TOOL_LABEL[toolList[0]] ?? '工具'}`
              : (REASON_LABEL[gate.reason ?? 'material'] ?? '不可用');

          return `<div class="craft-row${gate.ok ? '' : ' is-disabled'}">
            <div class="craft-row-main">
              <div class="craft-row-head">
                <span class="craft-row-name">${escapeHtml(r.name)}</span>
                <span class="craft-row-time">${craft.effectiveTimeCost(r)} 分钟</span>
                ${weightTag}
              </div>
              ${recipeTab === 'repair' && r.desc ? `<div class="craft-row-desc">${escapeHtml(r.desc)}</div>` : ''}
              <div class="craft-row-meta">
                ${inputs}
                ${toolReq}
                ${outputs ? `<span class="craft-out">→ ${outputs}</span>` : ''}
              </div>
            </div>
            <div class="craft-row-act">
              ${
                gate.ok
                  ? `<button type="button" class="craft-go" data-craft-go="${r.id}">${verb}</button>`
                  : `<span class="craft-go-disabled">${escapeHtml(disabledLabel)}</span>`
              }
            </div>
          </div>`;
        })
        .join('');
    };

    const renderSpellsHtml = (): string => {
      const s = engine.store.getState();
      const slots = craft.equippedSpells();
      const slotName = (id: string) => ARCHETYPE_SPELLS.find((d) => d.id === id)?.name ?? '空';

      const spellsHtml = ARCHETYPE_SPELLS.map((sp) => {
        const unlocked = isSpellUnlocked(s, sp);
        const equipped = sp.kind === 'passive' ? slots.passive === sp.id : slots.actives.includes(sp.id);
        return `<button type="button" class="craft-spell${equipped ? ' is-equipped' : ''}${unlocked ? '' : ' is-locked'}" data-craft-spell="${sp.id}" data-spell-kind="${sp.kind}" ${unlocked ? '' : 'disabled'}>
          <div class="craft-spell-head">
            <span class="craft-spell-name">${escapeHtml(sp.name)}</span>
            <span class="craft-spell-kind">${sp.kind === 'active' ? `耗魔 ${sp.mpCost}` : '被动'}</span>
          </div>
          <span class="craft-spell-desc">${escapeHtml(sp.combatDesc)}</span>
        </button>`;
      }).join('');

      const traits = REGIONS_META.filter((m) => m.trait && (s.playerTraits ?? []).includes(m.trait));
      const traitsHtml = traits.length
        ? traits.map((m) => `<span class="craft-trait-chip">${escapeHtml(m.traitName ?? '')}</span>`).join('')
        : '<span class="craft-trait-empty">暂无特质（任一区域探索满 100% 后获得）。</span>';

      return `
        <div class="craft-slots-bar">
          <div class="craft-slot-box${slots.actives[0] ? ' is-filled' : ''}">
            <span class="craft-slot-k">主动 1</span>
            <span class="craft-slot-v">${escapeHtml(slotName(slots.actives[0]))}</span>
          </div>
          <div class="craft-slot-box${slots.actives[1] ? ' is-filled' : ''}">
            <span class="craft-slot-k">主动 2</span>
            <span class="craft-slot-v">${escapeHtml(slotName(slots.actives[1]))}</span>
          </div>
          <div class="craft-slot-box${slots.passive ? ' is-filled' : ''}">
            <span class="craft-slot-k">被动</span>
            <span class="craft-slot-v">${escapeHtml(slotName(slots.passive))}</span>
          </div>
        </div>
        <div class="craft-spell-list">${spellsHtml}</div>
        <div class="craft-traits-block">
          <div class="craft-section-label">已获得特质</div>
          <div class="craft-traits-list">${traitsHtml}</div>
        </div>
      `;
    };

    const render = () => {
      const s = engine.store.getState();
      const tier = nutritionTier(s.stats.nutrition ?? 100);
      const tierLabel = tier === 'deficient' ? '营养不足' : tier === 'steady' ? '营养充足' : '营养正常';
      const tierTone = tier === 'deficient' ? 'is-low' : tier === 'steady' ? 'is-high' : '';

      const tabsHtml = TAB_ORDER.map(
        (t) =>
          `<button type="button" role="tab" aria-selected="${t === tab}" class="craft-tab${t === tab ? ' is-active' : ''}" data-craft-tab="${t}">${TAB_LABEL[t]}</button>`,
      ).join('');

      body.innerHTML = `
        <div class="craft-head">
          <div class="craft-tabs" role="tablist">${tabsHtml}</div>
          <div class="craft-head-right">
            ${tab === 'alchemy' ? `<span class="craft-nutrition ${tierTone}">${tierLabel}</span>` : ''}
            <button type="button" class="modal-close-btn" data-close="1" aria-label="关闭">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square"><path d="M6 6l12 12M18 6L6 18"/></svg>
            </button>
          </div>
        </div>
        <div class="craft-body">
          ${tab === 'spells' ? renderSpellsHtml() : `<div class="craft-list">${renderRecipesHtml(tab)}</div>`}
        </div>
        ${notice ? `<div class="craft-notice ${notice.tone === 'good' ? 'is-good' : 'is-warn'}">${escapeHtml(notice.text)}</div>` : ''}
      `;

      body.querySelector('[data-close]')?.addEventListener('click', close);
      body.querySelectorAll<HTMLButtonElement>('[data-craft-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          tab = btn.dataset.craftTab as CraftTab;
          notice = null;
          render();
        });
      });
      body.querySelectorAll<HTMLButtonElement>('[data-craft-go]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const recipe = CRAFT_RECIPES.find((r) => r.id === btn.dataset.craftGo);
          if (!recipe) return;
          const result = craft.craft(recipe.id);
          if (result.ok) {
            const mins = craft.effectiveTimeCost(recipe);
            const verb = recipe.repairSlot ? '已修补' : ACTION_VERB[recipe.tab];
            notice = result.coatRestored
              ? { text: `已修补外套，护雾恢复至 50%（耗时 ${mins} 分钟）`, tone: 'good' }
              : { text: `${verb}：${recipe.name}（耗时 ${mins} 分钟）`, tone: 'good' };
          } else {
            notice = { text: '条件不足，无法操作。', tone: 'warn' };
          }
          render();
        });
      });
      body.querySelectorAll<HTMLButtonElement>('[data-craft-spell]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const spellId = btn.dataset.craftSpell!;
          const kind = btn.dataset.spellKind as 'active' | 'passive';
          const slots2 = craft.equippedSpells();
          if (kind === 'passive') {
            if (slots2.passive === spellId) {
              engine.store.mutate((st) => {
                st.archetypeSlots.passive = '';
              });
            } else {
              craft.equipSpell(spellId, 'passive');
            }
          } else {
            const target = slots2.actives.includes(spellId)
              ? slots2.actives[0] === spellId
                ? 'active0'
                : 'active1'
              : slots2.actives[0] === ''
                ? 'active0'
                : 'active1';
            craft.equipSpell(spellId, target);
          }
          notice = { text: '术式已更新。', tone: 'good' };
          render();
        });
      });
    };

    render();
  });
}
