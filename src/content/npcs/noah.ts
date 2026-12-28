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
  schedule: {
    sleepTime: '23:00',
    wakeTime: '06:30',
    slots: [
      { start: '23:00', end: '06:30', locationId: 'dorm_hub', activity: '在寝室休息' },
      { start: '06:30', end: '23:00', locationId: 'dorm_hub', activity: '在宿舍房间里' },
    ],
  },
  descriptionKey: 'npc.noah.desc',
};

export default npc;
