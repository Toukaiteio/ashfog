import type { Condition, Effect } from '../types';
import type { WeatherKind } from '../climate';

export const ENCOUNTER_AREAS = ['dorm', 'campus', 'oran', 'poplar', 'qinghe'] as const;
export type EncounterArea = typeof ENCOUNTER_AREAS[number];
export type EncounterStage = 'offered' | 'intro' | 'choice' | 'result';
export interface RegionalEncounterOption {
  id: string;
  minutes: number;
  experience: number;
  condition?: Condition;
  costs?: Effect[];
  rewards?: Effect[];
}
export interface RegionalEncounterDef {
  id: string;
  area: EncounterArea;
  nodes: readonly string[];
  hours: readonly [number, number];
  condition?: Condition;
  weather?: readonly WeatherKind[];
  npcId?: string;
  companion?: boolean;
  follows?: { id: string; optionId: string; minutes: number };
  maxOccurrences?: number;
  cooldownMinutes?: number;
  options: readonly RegionalEncounterOption[];
}
export interface RegionalEncounterState {
  rngState: number;
  lastCheckAt: number;
  day: number;
  dailyCount: number;
  areaDays: Partial<Record<EncounterArea, number>>;
  records: Record<string, { seen: number; lastSeenAt: number; completedAt?: number; optionId?: string }>;
  active?: { id: string; nodeId: string; offeredAt: number; stage: EncounterStage; optionId?: string };
}
export interface RegionalEncounterRequest {
  id: string;
  action: 'open' | 'ready' | 'resolve' | 'finish';
  optionId?: string;
}
