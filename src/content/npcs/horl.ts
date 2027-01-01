import type { NpcDefinition } from '../../core/npc/types';
import { HORL_RESTORED_RULE } from '../homecoming/schedules';

const npc: NpcDefinition = {
  id: 'horl',
  name: '霍尔老师',
  gender: 'male',
  romanceable: false,
  noAttitude: true,
  schedule: {
    sleepTime: '00:00',
    wakeTime: '06:00',
    priorities: [HORL_RESTORED_RULE],
    slots: [
      { start: '00:00', end: '06:00', locationId: 'dorm_keeper', activity: '在值班室休息' },
      { start: '06:00', end: '00:00', locationId: 'dorm_hall', activity: '守在总魔石灯旁' },
    ],
  },
  descriptionKey: 'npc.hall.horl.desc',
};

export default npc;
