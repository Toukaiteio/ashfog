import type { ContentRegistry } from '../core/Registry';
import type { GameState } from '../core/types';
import { getClimateView } from '../core/climate';
import type { ClimateView, ThermalStage } from '../core/climate';
import { escapeHtml } from './Modals';

export interface ClimateDetailField {
  id: string;
  label: string;
  value: string;
}

/** 只展示游戏状态，温度推进与受寒分档由核心负责。 */
export function isClimateHudVisible(state: GameState): boolean {
  return state.phase === 'world'
    && state.player.flags.prologue_completed === true
    && state.unlockedHud.environment;
}

function visibleClimate(reg: ContentRegistry, state: GameState): ClimateView | null {
  if (!isClimateHudVisible(state)) return null;
  const view = getClimateView(reg, state);
  return view.active ? view : null;
}

export function formatClimateTemperature(reg: ContentRegistry, temperatureC: number): string {
  const value = Math.abs(temperatureC) < 0.05 ? 0 : temperatureC;
  return reg.t('climate.temperature', { value: value.toFixed(1) });
}

export function formatClimateDamageModifier(reg: ContentRegistry, multiplier: number): string {
  const percent = Math.max(0, Math.round((1 - multiplier) * 100));
  return percent === 0
    ? reg.t('climate.damage.none')
    : reg.t('climate.damage.reduced', { percent });
}

/** 桌面与手机共用的天气按钮，具体体温留在详情里。 */
export function renderClimateTopbarHtml(reg: ContentRegistry, state: GameState): string {
  const view = visibleClimate(reg, state);
  if (!view) return '';
  return escapeHtml(reg.t('climate.topbar', {
    weather: reg.t(`climate.weather.${view.weather}`),
    temperature: reg.t('climate.temperature', { value: view.ambientTemperatureC }),
  }));
}

/** 仅复用状态标签样式，不往存档里添加限时 Buff。 */
export function renderClimateStatusHtml(reg: ContentRegistry, state: GameState): string {
  if (!state.unlockedHud.survival) return '';
  const view = visibleClimate(reg, state);
  if (!view || view.stage === 'normal') return '';
  const name = escapeHtml(reg.t(`climate.stage.${view.stage}`));
  return `<button type="button" class="buff-tag climate-status" data-climate-detail="status" data-thermal-stage="${view.stage}" aria-label="${name}"><span class="buff-name">${name}</span></button>`;
}

export function getClimateDetailFields(reg: ContentRegistry, state: GameState): ClimateDetailField[] {
  const view = visibleClimate(reg, state);
  if (!view) return [];
  const field = (id: string, value: string): ClimateDetailField => ({
    id,
    label: reg.t(`climate.detail.${id}`),
    value,
  });
  const fields = [
    field('body_temperature', formatClimateTemperature(reg, view.bodyTemperatureC)),
    field('thermal_stage', reg.t(`climate.stage.${view.stage}`)),
    field('weather', reg.t(`climate.weather.${view.weather}`)),
    field('ambient_temperature', formatClimateTemperature(reg, view.ambientTemperatureC)),
    field('exposure', reg.t(`climate.exposure.${view.exposure}`)),
  ];
  if (view.exposure === 'indoor') {
    fields.push(field('outdoor_temperature', formatClimateTemperature(reg, view.outdoorTemperatureC)));
  }
  fields.push(
    field('clothing', reg.t(view.clothing.sufficient ? 'climate.clothing.sufficient' : 'climate.clothing.insufficient')),
    field('missing_areas', view.clothing.missingAreas.length
      ? view.clothing.missingAreas.map((area) => reg.t(`climate.area.${area}`)).join(reg.t('climate.list_separator'))
      : reg.t('climate.clothing.no_missing_areas')),
    field('damage_modifier', formatClimateDamageModifier(reg, view.damageMultiplier)),
  );
  return fields;
}

export function renderClimateDetailHtml(reg: ContentRegistry, state: GameState): string {
  const fields = getClimateDetailFields(reg, state);
  if (!fields.length) return '';
  return `<div class="edc-content">
    <div class="edc-head">
      <span class="edc-type">${escapeHtml(reg.t('climate.detail.type'))}</span>
      <span class="edc-title">${escapeHtml(reg.t('climate.detail.title'))}</span>
    </div>
    <dl class="edc-climate-fields">${fields.map(({ id, label, value }) => `<div class="edc-climate-field" data-field="climate-${id}"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>
  </div>`;
}

/** 同步操作可能分段推进时间，只提示最后一档；读档和取消时废弃待发提醒。 */
export class ClimateStageReminders {
  private baseline: { runId: string; stage: ThermalStage } | null = null;
  private pending: { runId: string; stage: ThermalStage; text: string } | null = null;
  private generation = 0;
  private queued = false;

  constructor(
    private readonly reg: ContentRegistry,
    private readonly notify: (text: string) => void,
  ) {}

  sync(state: GameState, silent = false): void {
    const view = visibleClimate(this.reg, state);
    if (!view) {
      this.reset();
      return;
    }
    if (silent || !this.baseline || this.baseline.runId !== state.runId) {
      this.reset();
      this.baseline = { runId: state.runId, stage: view.stage };
      return;
    }
    if (this.pending?.stage === view.stage || (!this.pending && this.baseline.stage === view.stage)) return;
    this.pending = {
      runId: state.runId,
      stage: view.stage,
      text: this.reg.t('climate.reminder', {
        stage: this.reg.t(`climate.stage.${view.stage}`),
        penalty: formatClimateDamageModifier(this.reg, view.damageMultiplier),
      }),
    };
    if (this.queued) return;
    this.queued = true;
    const generation = this.generation;
    queueMicrotask(() => {
      if (generation !== this.generation) return;
      this.queued = false;
      const pending = this.pending;
      this.pending = null;
      if (!pending || !this.baseline || pending.runId !== this.baseline.runId) return;
      const changed = pending.stage !== this.baseline.stage;
      this.baseline = { runId: pending.runId, stage: pending.stage };
      if (changed) this.notify(pending.text);
    });
  }

  reset(): void {
    this.generation++;
    this.baseline = null;
    this.pending = null;
    this.queued = false;
  }
}
