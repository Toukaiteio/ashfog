import type { ContentRegistry } from '../core/Registry';
import type { GameState } from '../core/types';
import { exposurePerHour, fogEnvironment } from '../core/corruption';
import { corruptionSymptoms } from '../core/corruptionRules';
import { getCorruptionGrowthMultiplier } from '../core/equipment';
import { LAMP_CORRUPTION_RECOVER_PER_HOUR } from '../core/WorldSimulation';
import { roundTo } from '../core/numeric';
import { escapeHtml } from './Modals';

/** 桌面属性详情与移动端点按说明共用同一份呈现快照，不读引擎中的未来状态。 */
export function corruptionStatView(reg: ContentRegistry, state: GameState) {
  const env = fogEnvironment(state);
  const symptoms = corruptionSymptoms(state);
  const warded = state.player.flags.campus_ward_site === state.locationId;
  const vigil = state.vigilLight === 'dim' ? 0.8 : state.vigilLight === 'dark' ? 0.5 : 1;
  const rate = !env.active ? 0 : env.sheltered
    ? -(LAMP_CORRUPTION_RECOVER_PER_HOUR * vigil + ((state.stats.nutrition ?? 100) >= 75 ? 1 : 0))
    : warded ? 0 : exposurePerHour(reg, state);
  const trend = rate < 0 ? reg.t('stat.corruption.detail.recover', { value: roundTo(-rate, 2) })
    : rate > 0 ? reg.t('stat.corruption.detail.exposure', { value: roundTo(rate, 2) })
      : reg.t('stat.corruption.detail.no_change');
  const modifier = roundTo((getCorruptionGrowthMultiplier(reg, state) - 1) * 100, 1);
  return {
    active: env.active,
    stage: symptoms.id,
    status: reg.t(`stat.corruption.stage.${symptoms.id}`),
    title: `${reg.t('stat.corruption.name')} ${roundTo(state.stats.corruption ?? 0, 2)} / 100 · ${symptoms.name}`,
    fields: [
      { label: reg.t('stat.corruption.detail.environment'), value: env.active && warded && !env.sheltered ? reg.t('stat.corruption.detail.ward') : env.label },
      { label: reg.t('stat.corruption.detail.trend'), value: trend },
      { label: reg.t('stat.corruption.detail.equipment'), value: `${modifier > 0 ? '+' : ''}${modifier}%` },
    ],
    symptoms: symptoms.description,
    description: reg.t('stat.corruption.desc'),
  };
}

export function corruptionStatDetailText(reg: ContentRegistry, state: GameState): string {
  const view = corruptionStatView(reg, state);
  return [view.title, ...view.fields.map(field => `${field.label}：${field.value}`), view.symptoms, view.description].join('\n');
}

export function syncCorruptionStat(reg: ContentRegistry, state: GameState, root: HTMLElement): void {
  const view = corruptionStatView(reg, state);
  root.dataset.corruptionStage = view.stage;
  const status = root.querySelector<HTMLElement>('[data-corruption-status]');
  if (status) {
    status.textContent = view.active ? view.status : '';
    status.hidden = !view.active;
  }
  root.setAttribute('aria-label', `${view.title}，${reg.t('stat.corruption.detail.open')}`);
  const tooltip = root.querySelector<HTMLElement>('.stat-tooltip');
  if (!tooltip) return;
  const html = `<strong class="corruption-detail-title">${escapeHtml(view.title)}</strong><dl class="corruption-fields">${view.fields.map(field =>
    `<div><dt>${escapeHtml(field.label)}</dt><dd>${escapeHtml(field.value)}</dd></div>`,
  ).join('')}</dl><p>${escapeHtml(view.symptoms)}</p><p>${escapeHtml(view.description)}</p>`;
  if (tooltip.innerHTML !== html) tooltip.innerHTML = html;
}
