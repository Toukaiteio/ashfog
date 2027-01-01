import type { NpcDefinition } from '../../core/npc/types';
import { VERA_RESTORED_RULE } from '../homecoming/schedules';

const npc: NpcDefinition = {
  id: 'vera',
  name: '薇拉老师',
  gender: 'female',
  romanceable: false,
  noAttitude: true,
  schedule: {
    sleepTime: '23:00',
    wakeTime: '06:30',
    priorities: [VERA_RESTORED_RULE],
    slots: [
      { start: '23:00', end: '06:30', locationId: 'clinic_rest', activity: '在值班室休息' },
      { start: '06:30', end: '23:00', locationId: 'dorm_hall', activity: '在大厅照看伤患' },
    ],
  },
  descriptionKey: 'npc.hall.vera.desc',
};

export default npc;
