import type { GameEngine } from '../core/GameEngine';
import type { GameState } from '../core/types';
import { ARCHETYPE_SPELLS, isSpellUnlocked } from '../core/systems/config';
import {
  ATTRIBUTES, ATTRIBUTE_MAX, attribute, dexterityDiscount, manaRegenBonus,
  payableSpellMp, readProgression, spellPower, type AttributeId,
} from '../core/systems/progression';
import { isFreeWorldMap } from '../core/systems/worldMap';
import { COURSES, courseProgress } from '../core/systems/academics';

export function renderAcademicProgress(s: GameState): string {
  if (!s.player.flags.academy_enrolled) return '';
  return `<div class="rpg-academics"><div class="rpg-heading">大学课程</div>
    ${COURSES.map(c => {
      const p = courseProgress(s, c.id);
      return `<div class="rpg-course"><span>${c.title}</span><span>${p.passed ? '已通过' : `${p.knowledge} / 100`}</span></div>`;
    }).join('')}
    </div>`;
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
      <div class="rpg-heading">已学法术<span data-spell-count></span></div>
      <div class="rpg-spells">${ARCHETYPE_SPELLS.map((spell) => `<div class="rpg-spell" data-rpg-spell="${spell.id}">
        <span data-name></span><span class="rpg-note" data-cost></span>
      </div>`).join('')}</div>
    </div>`;
  }
  for (const spell of ARCHETYPE_SPELLS) {
    const row = host.querySelector<HTMLElement>(`[data-rpg-spell="${spell.id}"]`)!;
    row.hidden = !isSpellUnlocked(s, spell);
    if (row.hidden) continue;
    text(row, '[data-name]', spell.name);
    text(row, '[data-cost]', spell.kind === 'passive' ? '被动' : `${Number(payableSpellMp(s, spell.mpCost, spell.id).toFixed(2))} 魔`);
  }
  text(host, '[data-spell-count]', String(ARCHETYPE_SPELLS.filter(spell => isSpellUnlocked(s, spell)).length));
}

/** 两个 HUD 各自持有原生折叠状态；刷新只更新数值，不替换可聚焦节点。 */
export function renderProgression(engine: GameEngine, host: HTMLElement): void {
  let details = host.querySelector<HTMLDetailsElement>('details.rpg-progress');
  if (!details) {
    host.innerHTML = `<details class="rpg-progress">
      <summary><span class="rpg-level">等级 <strong data-rpg-level></strong></span><span class="rpg-xp" data-rpg-xp></span><span data-rpg-points aria-live="polite"></span><span class="rpg-chevron" aria-hidden="true"></span></summary>
      <div class="rpg-xp-track" role="progressbar" aria-label="升级经验" aria-valuemin="0"><span data-rpg-xp-fill></span></div>
      <div class="rpg-attributes">${ATTRIBUTES.map((id) => `<div class="rpg-attribute" data-rpg-attribute="${id}">
        <span class="rpg-attribute-name">${names[id]}</span><span class="rpg-attribute-value" data-value></span>
        <button type="button" aria-label="${names[id]}加一点">+</button>
      </div>`).join('')}</div>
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
  text(details, '[data-rpg-level]', String(level));
  text(details, '[data-rpg-points]', points > 0 ? `+${points}` : '');
  const pointsEl = details.querySelector<HTMLElement>('[data-rpg-points]')!;
  pointsEl.hidden = points === 0;
  pointsEl.setAttribute('aria-label', `可用属性点 ${points}`);
  pointsEl.title = `可用属性点 ${points}`;
  text(details, '[data-rpg-xp]', required ? `${experience} / ${required}` : '满级');
  const xpTrack = details.querySelector<HTMLElement>('.rpg-xp-track')!;
  xpTrack.setAttribute('aria-valuenow', String(required ? experience : 1));
  xpTrack.setAttribute('aria-valuemax', String(required || 1));
  details.querySelector<HTMLElement>('[data-rpg-xp-fill]')!.style.width = `${required ? Math.min(100, experience / required * 100) : 100}%`;
  if (!details.open) return;
  const canSpend = isFreeWorldMap(s) && !s.practice && !s.combat && !s.pendingChoiceText;
  for (const id of ATTRIBUTES) {
    const row = details.querySelector<HTMLElement>(`[data-rpg-attribute="${id}"]`)!;
    const value = attribute(s, id);
    text(row, '[data-value]', String(value));
    row.title = `${bonus(s, id)} · 上限 ${ATTRIBUTE_MAX}`;
    const button = row.querySelector('button')!;
    const available = canSpend && points > 0 && value < ATTRIBUTE_MAX;
    button.setAttribute('aria-disabled', String(!available));
    button.title = value >= ATTRIBUTE_MAX ? '已达上限' : !canSpend ? '自由行动时可加点' : points === 0 ? '暂无可用属性点' : `${names[id]}加一点`;
    button.tabIndex = available ? 0 : -1;
  }
  renderSpellLoadout(engine, details.querySelector<HTMLElement>('[data-rpg-loadout]')!);
  const academicHost = details.querySelector<HTMLElement>('[data-academic-progress]')!;
  const academicHtml = renderAcademicProgress(s);
  if (academicHost.innerHTML !== academicHtml) academicHost.innerHTML = academicHtml;
}
