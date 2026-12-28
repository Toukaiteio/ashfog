import type { NpcDefinition } from '../../core/npc/types';

const npc: NpcDefinition = {
  id: 'ailin',
  name: '艾琳',
  gender: 'female',
  romanceable: false,
  initialAffection: 10,
  schedule: {
    sleepTime: '22:30',
    wakeTime: '07:30',
    slots: [
      { start: '22:30', end: '07:30', locationId: 'dorm_304', activity: '在 304 寝室休息' },
      { start: '07:30', end: '22:30', locationId: 'dorm_hall', activity: '在宿舍楼大厅' },
    ],
  },
  descriptionKey: 'npc.ailin.desc',
};

export default npc;
