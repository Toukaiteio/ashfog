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
      { id: 'restored_campus_barter', when: { hasFlag: 'campus_restored' }, slots: [
        { start: '23:30', end: '07:30', locationId: 'dorm_304', activity: '回寝室睡觉，摊位暂停交换' },
        { start: '07:30', end: '08:30', locationId: 'dorm_hall', activity: '吃早饭，摆好交换用的物品' },
        { start: '08:30', end: '11:30', locationId: 'dorm_hall', activity: '在大厅交换物资，记录大家的急需' },
        { start: '11:30', end: '13:00', locationId: 'campus_canteen', activity: '去食堂吃午饭，顺便取要换的食品' },
        { start: '13:00', end: '17:30', locationId: 'dorm_hall', activity: '整理交换物品，替外出的学生保留口信' },
        { start: '17:30', end: '19:00', locationId: 'dorm_hall', activity: '吃晚饭，和艾琳一起核对当天的物资' },
        { start: '19:00', end: '21:00', locationId: 'region_study_room', activity: '整理账目，抽空看一会儿书' },
        { start: '21:00', end: '23:30', locationId: 'dorm_304', activity: '收摊后洗漱，和艾琳聊聊当天的事' },
      ] },
    ],
    slots: [
      { start: '23:30', end: '07:30', locationId: 'dorm_304', activity: '回 304 寝室休息' },
      { start: '07:30', end: '23:30', locationId: 'dorm_hall', activity: '在宿舍楼大厅' },
    ],
  },
  descriptionKey: 'npc.hall.lina.desc',
};

export default npc;
