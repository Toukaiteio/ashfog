import type { MapLayoutProfile } from '../../../core/systems/exploreMapTypes';
import { ambientRef, slotRef } from './shared';

export const aisleLayout: MapLayoutProfile = {
  slots: [
    { col: 1, row: 0, x: 390, y: 78, labelPos: 'right' },
    { col: 1, row: 1, x: 390, y: 178, labelPos: 'top' },
    { col: 0, row: 1, x: 184, y: 178, labelPos: 'top' },
    { col: 2, row: 1, x: 596, y: 178, labelPos: 'top' },
    { col: 1, row: 2, x: 390, y: 288, labelPos: 'bottom' },
    { col: 0, row: 2, x: 184, y: 288, labelPos: 'bottom' },
    { col: 2, row: 2, x: 596, y: 288, labelPos: 'bottom' },
    { col: 1, row: 3, x: 390, y: 392, labelPos: 'right' },
  ],
  edges: [
    { from: 0, to: 1, style: 'straight', tier: 'primary' },
    { from: 1, to: 2, style: 'straight', tier: 'secondary' },
    { from: 1, to: 3, style: 'straight', tier: 'secondary' },
    { from: 1, to: 4, style: 'straight', tier: 'primary' },
    { from: 4, to: 5, style: 'straight', tier: 'secondary' },
    { from: 4, to: 6, style: 'straight', tier: 'secondary' },
    { from: 4, to: 7, style: 'straight', tier: 'primary' },
    { from: 2, to: 5, style: 'straight', tier: 'secondary' },
    { from: 3, to: 6, style: 'straight', tier: 'secondary' },
  ],
  ambientSlots: [
    { x: 112, y: 118, labelPos: 'right', kind: 'ambient' },
    { x: 668, y: 118, labelPos: 'left', kind: 'ambient' },
    { x: 286, y: 132, labelPos: 'top', kind: 'ambient' },
    { x: 494, y: 132, labelPos: 'top', kind: 'ambient' },
    { x: 286, y: 232, labelPos: 'bottom', kind: 'ambient' },
    { x: 494, y: 232, labelPos: 'bottom', kind: 'ambient' },
    { x: 534, y: 392, labelPos: 'right', kind: 'ambient' },
  ],
  ambientEdges: [
    { from: ambientRef(0), to: slotRef(2), style: 'straight', tier: 'ambient' },
    { from: ambientRef(1), to: slotRef(3), style: 'straight', tier: 'ambient' },
    { from: ambientRef(2), to: slotRef(0), style: 'diag', tier: 'ambient' },
    { from: ambientRef(3), to: slotRef(0), style: 'diag', tier: 'ambient' },
    { from: ambientRef(4), to: slotRef(2), style: 'diag', tier: 'ambient' },
    { from: ambientRef(4), to: slotRef(4), style: 'diag', tier: 'ambient' },
    { from: ambientRef(5), to: slotRef(3), style: 'diag', tier: 'ambient' },
    { from: ambientRef(5), to: slotRef(4), style: 'diag', tier: 'ambient' },
    { from: ambientRef(6), to: slotRef(7), style: 'straight', tier: 'ambient' },
  ],
  lamps: [],
  blueprintSvg: '',
};
