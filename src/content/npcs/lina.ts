import type { NpcDefinition } from '../../core/npc/types';

const npc: NpcDefinition = {
  id: 'lina',
  name: '莉娜',
  gender: 'female',
  romanceable: true,
  initialAffection: 10,
  schedule: {
    sleepTime: '23:30',
    wakeTime: '07:30',
    slots: [
      { start: '23:30', end: '07:30', locationId: 'dorm_304', activity: '回 304 寝室休息' },
      { start: '07:30', end: '23:30', locationId: 'dorm_hall', activity: '在宿舍楼大厅' },
    ],
  },
  descriptionKey: 'npc.hall.lina.desc',
};

export default npc;
