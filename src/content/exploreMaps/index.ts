import type { MapLayoutProfile, RegionMapConfig } from '../../core/systems/exploreMapTypes';
import { MAP_LAYOUT_PROFILES } from './layouts';
import { REGION_MAP_CONFIGS } from './regions';

const DEFAULT_REGION_CONFIG: RegionMapConfig = {
  layout: 'outdoor_loop',
  ambientLabels: [],
};

export function getRegionMapConfig(regionId: string): RegionMapConfig {
  return REGION_MAP_CONFIGS[regionId] ?? DEFAULT_REGION_CONFIG;
}

export function getRegionMapProfile(regionId: string): MapLayoutProfile {
  return MAP_LAYOUT_PROFILES[getRegionMapConfig(regionId).layout];
}

export { MAP_LAYOUT_PROFILES, REGION_MAP_CONFIGS };
