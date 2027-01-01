import type { ContentRegistry } from './Registry';
import type { ClimateState, GameState } from './types';
import { getClothingProtection, type ClothingProtection } from './equipment';
import { regionMetaByNodeId } from './systems/config';
import { roadSite } from './systems/roadConfig';

export type WeatherKind = 'fair' | 'overcast' | 'rain' | 'wind';
export type ThermalStage = 'normal' | 'chilly' | 'cold' | 'very_cold';
export type ThermalExposure = 'indoor' | 'outdoor';

export const CLIMATE_RULES = {
  normalTemperatureC: 36.6,
  chillyTemperatureC: 36.3,
  coldTemperatureC: 36,
  veryColdTemperatureC: 35.7,
  minTemperatureC: 35.6,
  weatherPeriodMinutes: 360,
  indoorRecoveryPerMinute: 0.02,
  outdoorRecoveryPerMinute: 0.01,
  baseCoolingPerMinute: 0.006,
  coolingPerDegree: 0.0002,
  windOrRainPerMinute: 0.001,
} as const;

export interface ClimateView {
  active: boolean;
  weather: WeatherKind;
  ambientTemperatureC: number;
  outdoorTemperatureC: number;
  bodyTemperatureC: number;
  stage: ThermalStage;
  exposure: ThermalExposure;
  clothing: ClothingProtection;
  damageMultiplier: number;
}

// 逐小时的基准气温；天气只修正温度和暴露速度，不参与雾潮或探索抽取。
const HOURLY_TEMPERATURES = [
  17, 16, 16, 15, 15, 15, 16, 17, 18, 19, 20, 21,
  22, 23, 23, 23, 22, 21, 20, 19, 18, 18, 17, 17,
];
const WEATHER_OFFSET: Record<WeatherKind, number> = { fair: 0, overcast: -1, rain: -3, wind: -2 };
const DAMAGE_MULTIPLIERS: Record<ThermalStage, number> = { normal: 1, chilly: 1, cold: 0.95, very_cold: 0.9 };

export function createClimateState(seed: number): ClimateState {
  return { seed: (seed ^ 0x73d4a29b) >>> 0, bodyTemperatureC: CLIMATE_RULES.normalTemperatureC };
}

/** 按绝对时间段取天气。读取、存档、跳时都不推进引擎的共享随机序列。 */
export function getWeather(seed: number, time: number): WeatherKind {
  const period = Math.floor(Math.max(0, time) / CLIMATE_RULES.weatherPeriodMinutes);
  let value = (seed + Math.imul(period + 1, 0x9e3779b9)) >>> 0;
  value = Math.imul(value ^ (value >>> 16), 0x21f0aaad);
  value = Math.imul(value ^ (value >>> 15), 0x735a2d97);
  const roll = ((value ^ (value >>> 15)) >>> 0) % 100;
  return roll < 40 ? 'fair' : roll < 70 ? 'overcast' : roll < 85 ? 'rain' : 'wind';
}

/** 雾中暴露不等于是否有屋顶；灯的燃料也不改变物理遮蔽。 */
export function getThermalExposure(state: GameState): ThermalExposure {
  const road = roadSite(state.locationId);
  if (road) return road.indoor ? 'indoor' : 'outdoor';
  switch (state.locationId) {
    case 'oran_avenue':
    case 'oran_station_plaza':
    case 'poplar_carriage_stop':
    case 'poplar_west_lane':
    case 'poplar_street':
    case 'poplar_market':
    case 'poplar_well':
    case 'region_rooftop':
    case 'campus_boulevard':
    case 'campus_fountain':
    case 'oran_south_gate':
    case 'campus_sports_field':
    case 'central_plaza':
    case 'world.fog_ruins':
    case 'world.watchtower':
      return 'outdoor';
    case 'campus_shop':
    case 'teaching_corridor':
    case 'region_clinic_wing':
      return 'indoor';
    default:
      return regionMetaByNodeId(state.locationId)?.indoor === false ? 'outdoor' : 'indoor';
  }
}

function atmosphere(seed: number, time: number, exposure: ThermalExposure) {
  const weather = getWeather(seed, time);
  const hour = Math.floor(Math.max(0, time) / 60) % 24;
  const outdoorTemperatureC = HOURLY_TEMPERATURES[hour] + WEATHER_OFFSET[weather];
  const ambientTemperatureC = exposure === 'outdoor' ? outdoorTemperatureC : Math.round(21 + (outdoorTemperatureC - 18) / 4);
  return { weather, ambientTemperatureC, outdoorTemperatureC };
}

export function getThermalStage(temperatureC: number): ThermalStage {
  if (temperatureC <= CLIMATE_RULES.veryColdTemperatureC) return 'very_cold';
  if (temperatureC <= CLIMATE_RULES.coldTemperatureC) return 'cold';
  if (temperatureC <= CLIMATE_RULES.chillyTemperatureC) return 'chilly';
  return 'normal';
}

function climateActive(state: GameState): boolean {
  return state.player.flags.prologue_completed === true;
}

export function getColdDamageMultiplier(state: GameState): number {
  return climateActive(state) ? DAMAGE_MULTIPLIERS[getThermalStage(state.climate.bodyTemperatureC)] : 1;
}

export function applyColdDamage(state: GameState, damage: number): number {
  if (damage <= 0) return 0;
  return Math.max(1, Math.round(damage * getColdDamageMultiplier(state)));
}

export function getClimateView(reg: ContentRegistry, state: GameState): ClimateView {
  const exposure = getThermalExposure(state);
  const active = climateActive(state);
  const { seed, bodyTemperatureC } = state.climate;
  const stage = active ? getThermalStage(bodyTemperatureC) : 'normal';
  return {
    active, exposure, bodyTemperatureC, stage,
    ...atmosphere(seed, state.time, exposure),
    clothing: getClothingProtection(reg, state),
    damageMultiplier: DAMAGE_MULTIPLIERS[stage],
  };
}

/**
 * time 已是本段终点。只在本函数内按气温与天气边界分段，不能为此重放全局时钟、睡眠或照护。
 * 单段内地点与衣着固定，变化方向不反转，抵达上下限即可结束长时间结算。
 */
export function advanceClimate(reg: ContentRegistry, state: GameState, minutes: number): ClimateState {
  const current = state.climate;
  if (!climateActive(state) || !Number.isFinite(minutes) || minutes <= 0) return current;
  const rules = CLIMATE_RULES;
  const exposure = getThermalExposure(state);
  const clothing = getClothingProtection(reg, state);
  let temperature = current.bodyTemperatureC;
  if (exposure === 'indoor' || clothing.sufficient) {
    const recovery = exposure === 'indoor' ? rules.indoorRecoveryPerMinute : rules.outdoorRecoveryPerMinute;
    temperature = Math.min(rules.normalTemperatureC, temperature + recovery * minutes);
  } else {
    // 缺鞋的影响远小于缺少上下装；叠穿外套可以挡风，但不能代替下装。
    const exposureFactor = (1 - clothing.coverage) / (1 + clothing.insulation * 0.5);
    let cursor = state.time - minutes;
    while (cursor < state.time && temperature > rules.minTemperatureC) {
      const nextHour = (Math.floor(cursor / 60) + 1) * 60;
      const nextWeather = (Math.floor(cursor / rules.weatherPeriodMinutes) + 1) * rules.weatherPeriodMinutes;
      const end = Math.min(state.time, nextHour, nextWeather);
      if (end <= cursor) break;
      const { weather, outdoorTemperatureC } = atmosphere(current.seed, cursor, exposure);
      const breeze = weather === 'rain' || weather === 'wind' ? rules.windOrRainPerMinute : 0;
      const rate = rules.baseCoolingPerMinute + Math.max(0, 22 - outdoorTemperatureC) * rules.coolingPerDegree + breeze;
      // 固定每分钟步长，跨任务保底点拆分行动时不会因重复舍入而提前或推迟一档。
      const perMinute = Math.round(rate * exposureFactor * 1e8) / 1e8;
      temperature = Math.max(rules.minTemperatureC, temperature - (end - cursor) * perMinute);
      cursor = end;
    }
  }
  // 仅消除浮点尾差，不能把每次短行动都取整到界面显示的十分位。
  const bodyTemperatureC = Math.round(temperature * 1e10) / 1e10;
  return bodyTemperatureC === current.bodyTemperatureC ? current : { ...current, bodyTemperatureC };
}
