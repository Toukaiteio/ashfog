import type { MapLayoutProfile } from '../../../core/systems/exploreMapTypes';
import { ambientRef, slotRef } from './shared';

export const corridorLayout: MapLayoutProfile = {
  slots: [
    { col: 0, row: 1, x: 112, y: 235, labelPos: 'top' },
    { col: 1, row: 1, x: 266, y: 235, labelPos: 'bottom' },
    { col: 1, row: 0, x: 256, y: 98, labelPos: 'top' },
    { col: 2, row: 1, x: 428, y: 235, labelPos: 'top' },
    { col: 2, row: 2, x: 422, y: 368, labelPos: 'bottom' },
    { col: 3, row: 1, x: 598, y: 235, labelPos: 'bottom' },
    { col: 3, row: 0, x: 572, y: 98, labelPos: 'top' },
    { col: 3, row: 2, x: 642, y: 368, labelPos: 'bottom' },
  ],
  edges: [
    { from: 0, to: 1, style: 'straight', tier: 'primary' },
    { from: 1, to: 2, style: 'straight', tier: 'secondary' },
    { from: 1, to: 3, style: 'straight', tier: 'primary' },
    { from: 3, to: 4, style: 'straight', tier: 'secondary' },
    { from: 3, to: 5, style: 'straight', tier: 'primary' },
    { from: 5, to: 6, style: 'diag', tier: 'secondary' },
    { from: 5, to: 7, style: 'diag', tier: 'secondary' },
    { from: 2, to: 6, style: 'straight', tier: 'secondary' },
  ],
  ambientSlots: [
    { x: 66, y: 120, labelPos: 'right', kind: 'passage' },
    { x: 190, y: 294, labelPos: 'bottom', kind: 'ambient' },
    { x: 348, y: 162, labelPos: 'top', kind: 'ambient' },
    { x: 348, y: 288, labelPos: 'bottom', kind: 'ambient' },
    { x: 514, y: 174, labelPos: 'top', kind: 'ambient' },
    { x: 702, y: 235, labelPos: 'top', kind: 'passage' },
    { x: 132, y: 368, labelPos: 'bottom', kind: 'ambient' },
  ],
  ambientEdges: [
    { from: ambientRef(0), to: slotRef(0), style: 'elbow', tier: 'ambient' },
    { from: ambientRef(1), to: slotRef(1), style: 'diag', tier: 'ambient' },
    { from: ambientRef(2), to: slotRef(2), style: 'diag', tier: 'ambient' },
    { from: ambientRef(2), to: slotRef(3), style: 'diag', tier: 'ambient' },
    { from: ambientRef(3), to: slotRef(4), style: 'diag', tier: 'ambient' },
    { from: ambientRef(4), to: slotRef(5), style: 'diag', tier: 'ambient' },
    { from: slotRef(5), to: ambientRef(5), style: 'straight', tier: 'primary' },
    { from: ambientRef(6), to: slotRef(0), style: 'straight', tier: 'ambient', dashed: true },
    { from: ambientRef(6), to: slotRef(4), style: 'straight', tier: 'ambient', dashed: true },
  ],
  lamps: [],
  blueprintSvg: '',
};
