import type { NpcDefinition } from '../../core/npc/types';

/**
 * 诺亚：首个核心 NPC，奥兰大学宿舍室友。
 * 特殊同性可攻略角色（romanceable: true）。
 */
const npc: NpcDefinition = {
  id: 'noah',
  name: '诺亚',
  gender: 'male',
  romanceable: true,
  initialAffection: 15,
  descriptionKey: 'npc.noah.desc',
};

export default npc;
