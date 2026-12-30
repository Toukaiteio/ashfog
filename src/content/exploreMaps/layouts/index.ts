import type { LayoutArchetype, MapLayoutProfile } from '../../../core/systems/exploreMapTypes';
import { aisleLayout } from './aisle';
import { basementLayout } from './basement';
import { corridorLayout } from './corridor';
import { outdoorLoopLayout } from './outdoorLoop';
import { roomsLayout } from './rooms';
import { terraceLayout } from './terrace';

export const MAP_LAYOUT_PROFILES: Record<LayoutArchetype, MapLayoutProfile> = {
  corridor: corridorLayout,
  rooms: roomsLayout,
  outdoor_loop: outdoorLoopLayout,
  terrace: terraceLayout,
  basement: basementLayout,
  aisle: aisleLayout,
};
