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
    priorities: [
      {
        id: 'care_ailin_coma',
        when: {
          all: [
            { hasFlag: 'lina_ailin_stage', equals: 'completed' },
            { npcStatus: 'ailin', equals: 'coma' },
          ],
        },
        slots: [
          { start: '23:30', end: '07:30', locationId: 'dorm_304', activity: '在 304 寝室守着艾琳休息' },
          { start: '07:30', end: '08:30', locationId: 'dorm_304', activity: '在 304 寝室照看昏迷的艾琳' },
          { start: '08:30', end: '09:00', locationId: 'corridor_dorm', activity: '端着热水经过走廊赶回 304' },
          { start: '09:00', end: '12:30', locationId: 'dorm_304', activity: '在 304 寝室照看昏迷的艾琳' },
          { start: '12:30', end: '13:00', locationId: 'dorm_hall', activity: '趁午间短暂下楼取些水和物资' },
          { start: '13:00', end: '17:30', locationId: 'dorm_304', activity: '在 304 寝室照看昏迷的艾琳' },
          { start: '17:30', end: '18:00', locationId: 'corridor_dorm', activity: '抱着换下来的布巾匆匆经过走廊' },
          { start: '18:00', end: '18:30', locationId: 'dorm_hall', activity: '傍晚下楼找薇拉打听照看的事，准备回 304' },
          { start: '18:30', end: '23:30', locationId: 'dorm_304', activity: '在 304 寝室照看昏迷的艾琳' },
        ],
      },
    ],
    slots: [
      { start: '23:30', end: '07:30', locationId: 'dorm_304', activity: '回 304 寝室休息' },
      { start: '07:30', end: '23:30', locationId: 'dorm_hall', activity: '在宿舍楼大厅' },
    ],
  },
  descriptionKey: 'npc.hall.lina.desc',
};

export default npc;
