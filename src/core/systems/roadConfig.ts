import type { RoadSiteDef } from './roadTypes';

/** 固定地理位置；只有当地的威胁与回收结果会变化。 */
export const ROAD_SITES: readonly RoadSiteDef[] = [
  { id: 'road_gate_watch', label: '南门检修口', magic: 1, shelterFlag: 'road_gate_lamp', discovery: 'watch' },
  { id: 'road_cargo_turn', label: '货运岔口', magic: 2, shelterFlag: 'road_cargo_lamp', discovery: 'cargo' },
  { id: 'road_broken_arch', label: '裂墙路口', magic: 2, shelterFlag: 'road_arch_lamp', discovery: 'arch' },
  { id: 'road_canal_steps', label: '河渠石阶', magic: 1, discovery: 'canal' },
  { id: 'road_service_hut', label: '检修小屋', magic: 1, indoor: true, shelterFlag: 'road_hut_lamp', discovery: 'hut' },
  { id: 'road_workshop_yard', label: '旧工坊院', magic: 3, discovery: 'yard' },
  { id: 'road_workshop_core', label: '工坊供魔室', magic: 3, indoor: true, guardian: 'fog_masonry_beast', discovery: 'core' },
];
export const roadSite = (id: string) => ROAD_SITES.find(site => site.id === id);
