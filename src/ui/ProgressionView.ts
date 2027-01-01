import type { GameEngine } from '../core/GameEngine';
import type { GameState } from '../core/types';
import { ARCHETYPE_SPELLS, isSpellUnlocked } from '../core/systems/config';
import { spellMastery, spellMasteryDiscount } from '../core/systems/spellMastery';
import {
  ATTRIBUTES, ATTRIBUTE_MAX, attribute, dexterityDiscount, manaRegenBonus,
  payableSpellMp, readProgression, spellPower, type AttributeId,
} from '../core/systems/progression';
import { isFreeWorldMap } from '../core/systems/worldMap';
import { COURSES, courseProgress } from '../core/systems/academics';

export function renderAcademicProgress(s: GameState): string {
  if (!s.player.flags.academy_enrolled) return '';
  return `<div class="rpg-academics"><div class="rpg-heading">大学课程<span>知识 60 可考核</span></div>
    ${COURSES.map(c => {
      const p = courseProgress(s, c.id);
      return `<div class="rpg-course"><span>${c.title}</span><span>${p.passed ? '已通过' : `${p.knowledge} / 100`}</span></div>`;
    }).join('')}
    <p class="rpg-note">阶梯教室 13:00–14:30 · 校医室 09:00–10:30 可开始上课或考核。自习在自习室；每日最多学习三次。课程不会限制主线进度。</p></div>`;
}

const names: Record<AttributeId, string> = { body: '体魄', magic: '魔力', focus: '专注', dexterity: '灵巧' };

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

/** 法术学会即可使用，技巧自动生效；不再显示装配槽和卸下按钮。 */
export function renderSpellLoadout(engine: GameEngine, host: HTMLElement): void {
  const s = engine.store.getState();
  if (!host.querySelector('.rpg-spellbook')) {
    host.innerHTML = `<div class="rpg-loadout rpg-spellbook">
      <div class="rpg-heading">已学法术<span>学会即可使用</span></div>
      ${ARCHETYPE_SPELLS.map((spell) => `<div class="rpg-spell" data-rpg-spell="${spell.id}">
        <div><span data-name></span> <span class="rpg-note" data-cost></span></div>
        <span class="rpg-note rpg-mastery" data-mastery></span>
        <div class="rpg-note rpg-description"></div>
      </div>`).join('')}
      <p class="rpg-note rpg-mastery-help">有效使用后熟练度 +0.5。每 20 点减少 2% 耗魔，最多 10%。学会即可解决对应的问题。</p>
    </div>`;
  }
  for (const spell of ARCHETYPE_SPELLS) {
    const row = host.querySelector<HTMLElement>(`[data-rpg-spell="${spell.id}"]`)!;
    row.hidden = !isSpellUnlocked(s, spell);
    if (row.hidden) continue;
    const mastery = spellMastery(s, spell.id);
    text(row, '[data-name]', spell.name);
    text(row, '[data-cost]', spell.kind === 'passive' ? '学会后自动生效' : `耗魔 ${Number(payableSpellMp(s, spell.mpCost, spell.id).toFixed(2))}`);
    text(row, '[data-mastery]', spell.kind === 'passive' ? '技巧' : `熟练度 ${Number(mastery.toFixed(1))} / 100`);
    text(row, '.rpg-description', spell.combatDesc);
    row.title = spell.kind === 'passive' ? spell.eventTag : `耗魔减少 ${Math.round(spellMasteryDiscount(s, spell.id) * 100)}%`;
  }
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
      <div data-academic-progress></div>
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
  const canSpend = isFreeWorldMap(s) && !s.practice && !s.combat && !s.pendingChoiceText;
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
  const academicHost = details.querySelector<HTMLElement>('[data-academic-progress]')!;
  const academicHtml = renderAcademicProgress(s);
  if (academicHost.innerHTML !== academicHtml) academicHost.innerHTML = academicHtml;
}
