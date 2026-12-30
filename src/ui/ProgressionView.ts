import type { GameEngine } from '../core/GameEngine';
import type { GameState } from '../core/types';
import { ARCHETYPE_SPELLS, equippedArchetypes, isSpellUnlocked } from '../core/systems/config';
import { PortableCraftEngine } from '../core/systems/portableCraft';
import {
  ATTRIBUTES, ATTRIBUTE_MAX, attribute, dexterityDiscount, manaRegenBonus,
  payableSpellMp, readProgression, spellPower, type AttributeId,
} from '../core/systems/progression';
import { isFreeWorldMap } from '../core/systems/worldMap';

const names: Record<AttributeId, string> = { body: '体魄', magic: '魔力', focus: '专注', dexterity: '灵巧' };
const slots = ['active0', 'active1', 'passive'] as const;
type Slot = typeof slots[number];
const slotNames: Record<Slot, string> = { active0: '主动 1', active1: '主动 2', passive: '被动' };

function text(host: HTMLElement, selector: string, value: string): void {
  const node = host.querySelector(selector)!;
  if (node.textContent !== value) node.textContent = value;
}

function bonus(s: GameState, id: AttributeId): string {
  const n = attribute(s, id);
  switch (id) {
    case 'body': return `近战 +${n} · 减伤 ${n}`;
    case 'magic': return `法伤 +${spellPower(s)} · 回魔 +${manaRegenBonus(s)}/分`;
    case 'focus': return `耗魔 −${n} · 解析 +${n}`;
    case 'dexterity': return `采集、施工耗时 −${dexterityDiscount(s)}%`;
  }
}

/** 随身整备和属性栏共享同一份装配控件，按下已选槽位即卸下。 */
export function renderSpellLoadout(engine: GameEngine, host: HTMLElement): void {
  const s = engine.store.getState();
  const equipped = equippedArchetypes(s);
  const current: Record<Slot, string> = {
    active0: equipped.actives[0], active1: equipped.actives[1], passive: equipped.passive,
  };
  if (!host.querySelector('.rpg-loadout')) {
    host.innerHTML = `<div class="rpg-loadout">
      <div class="rpg-heading">已学术式<span data-rpg-instruction></span></div>
      ${ARCHETYPE_SPELLS.map((spell) => `<div class="rpg-spell" data-rpg-spell="${spell.id}">
        <div><span data-name></span> <span class="rpg-note" data-cost></span></div>
        <div class="rpg-slot-controls">${slots.filter((slot) => slot.startsWith(spell.kind)).map((slot) =>
          `<button type="button" data-rpg-slot="${slot}">${slotNames[slot]}</button>`).join('')}</div>
        <div class="rpg-note rpg-description"></div>
      </div>`).join('')}
      <div class="rpg-note" data-life-spells></div>
    </div>`;
    const craft = new PortableCraftEngine(engine);
    host.querySelectorAll<HTMLButtonElement>('[data-rpg-slot]').forEach((button) => {
      button.onclick = () => {
        const id = button.closest<HTMLElement>('[data-rpg-spell]')!.dataset.rpgSpell!;
        const slot = button.dataset.rpgSlot as Slot;
        const selected = button.getAttribute('aria-pressed') === 'true';
        if (craft.equipSpell(selected ? '' : id, slot)) renderSpellLoadout(engine, host);
      };
    });
  }
  text(host, '[data-rpg-instruction]', s.combat ? '战斗中不可换装' : '再按已选槽可卸下');
  for (const spell of ARCHETYPE_SPELLS) {
    const row = host.querySelector<HTMLElement>(`[data-rpg-spell="${spell.id}"]`)!;
    row.hidden = !isSpellUnlocked(s, spell);
    if (row.hidden) continue;
    text(row, '[data-name]', spell.name);
    text(row, '[data-cost]', spell.kind === 'active' ? `耗魔 ${payableSpellMp(s, spell.mpCost)}` : '技巧');
    text(row, '.rpg-description', spell.combatDesc);
    row.querySelectorAll<HTMLButtonElement>('[data-rpg-slot]').forEach((button) => {
      const slot = button.dataset.rpgSlot as Slot;
      const selected = current[slot] === spell.id;
      const label = selected ? (slot === 'passive' ? '已装配' : `已装 ${slot === 'active0' ? 1 : 2}`) : slotNames[slot];
      if (button.textContent !== label) button.textContent = label;
      button.disabled = Boolean(s.combat);
      button.setAttribute('aria-pressed', String(selected));
      button.setAttribute('aria-label', `${spell.name}，${slotNames[slot]}`);
      button.title = `${selected ? '卸下' : '装入'}${slotNames[slot]}：${spell.name}`;
    });
  }
  const life: string[] = [];
  if (s.learnedSpells.includes('glimmer_scout')) life.push('微光探路');
  if (s.player.flags.spell_channel) life.push('导流');
  text(host, '[data-life-spells]', life.length ? `生活术式 · ${life.join('、')}（无需装配）` : '');
}

/** 两个 HUD 各自持有原生折叠状态；刷新只更新数值，不替换可聚焦节点。 */
export function renderProgression(engine: GameEngine, host: HTMLElement): void {
  let details = host.querySelector<HTMLDetailsElement>('details.rpg-progress');
  if (!details) {
    host.innerHTML = `<details class="rpg-progress">
      <summary><span data-rpg-level></span><span data-rpg-points aria-live="polite"></span></summary>
      <div class="rpg-heading"><span data-rpg-xp></span><span data-rpg-hint></span></div>
      ${ATTRIBUTES.map((id) => `<div class="rpg-attribute" data-rpg-attribute="${id}">
        <span>${names[id]} <span data-value></span></span><span class="rpg-note" data-bonus></span>
        <button type="button" aria-label="${names[id]}加一点">+1</button>
      </div>`).join('')}
      <div data-rpg-loadout></div>
    </details>`;
    details = host.querySelector<HTMLDetailsElement>('details.rpg-progress')!;
    details.ontoggle = () => renderProgression(engine, host);
    for (const id of ATTRIBUTES) {
      const button = details.querySelector<HTMLButtonElement>(`[data-rpg-attribute="${id}"] button`)!;
      button.onclick = () => {
        if (button.getAttribute('aria-disabled') === 'true') return;
        if (engine.dispatch({ type: 'ALLOCATE_POINT', attribute: id })) renderProgression(engine, host);
      };
    }
  }
  const s = engine.store.getState();
  const { level, experience, required, points } = readProgression(s);
  text(details, '[data-rpg-level]', `等级 ${level}`);
  text(details, '[data-rpg-points]', `可用点数 ${points}`);
  if (!details.open) return;
  const canSpend = isFreeWorldMap(s) && !s.practice && !s.combat && !s.exploreDeckV2 && !s.pendingChoiceText;
  text(details, '[data-rpg-xp]', required ? `经验 ${experience} / ${required}` : '已满级');
  text(details, '[data-rpg-hint]', canSpend ? `每项上限 ${ATTRIBUTE_MAX}` : '自由行动时可加点');
  for (const id of ATTRIBUTES) {
    const row = details.querySelector<HTMLElement>(`[data-rpg-attribute="${id}"]`)!;
    const value = attribute(s, id);
    text(row, '[data-value]', String(value));
    text(row, '[data-bonus]', bonus(s, id));
    const button = row.querySelector('button')!;
    const available = canSpend && points > 0 && value < ATTRIBUTE_MAX;
    button.setAttribute('aria-disabled', String(!available));
    button.tabIndex = available ? 0 : -1;
  }
  renderSpellLoadout(engine, details.querySelector<HTMLElement>('[data-rpg-loadout]')!);
}
