import type { MapNodeRef } from '../../../core/systems/exploreMapTypes';

export const slotRef = (index: number): MapNodeRef => ({ kind: 'slot', index });
export const ambientRef = (index: number): MapNodeRef => ({ kind: 'ambient', index });

export const COMPASS_SVG = `
  <g class="emap-bp-compass" transform="translate(728, 52)">
    <line x1="0" y1="-16" x2="0" y2="16" />
    <line x1="-16" y1="0" x2="16" y2="0" />
    <polygon points="0,-19 -4,-9 0,-12 4,-9" class="emap-bp-compass-tip" />
    <circle cx="0" cy="0" r="11" class="emap-bp-fine" />
    <text x="0" y="-23" text-anchor="middle" class="emap-bp-text">N</text>
  </g>
`;

export const SCALE_BAR_SVG = `
  <g class="emap-bp-scale" transform="translate(36, 444)">
    <line x1="0" y1="0" x2="96" y2="0" />
    <line x1="0" y1="-4" x2="0" y2="4" />
    <line x1="48" y1="-3" x2="48" y2="3" />
    <line x1="96" y1="-4" x2="96" y2="4" />
    <text x="0" y="-8" class="emap-bp-text">0</text>
    <text x="48" y="-8" text-anchor="middle" class="emap-bp-text">15m</text>
    <text x="96" y="-8" text-anchor="end" class="emap-bp-text">30m</text>
  </g>
`;
