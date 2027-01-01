import type { NpcDefinition } from '../../core/npc/types';
import { NOAH_HOMECOMING_RULES } from '../homecoming/schedules';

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
    priorities: [
      ...NOAH_HOMECOMING_RULES,
      {
        id: 'help_care_ailin',
        when: {
          all: [
            { hasFlag: 'noah_awake' },
            { npcStatus: 'noah', equals: 'normal' },
            { not: { npcRemoved: 'noah' } },
            { hasFlag: 'noah_helping_ailin' },
            { hasFlag: 'lina_ailin_stage', equals: 'completed' },
            { npcStatus: 'ailin', equals: 'coma' },
          ],
        },
        slots: [
          { start: '23:00', end: '06:30', locationId: 'dorm_hub', activity: '在宿舍房间休息' },
          { start: '06:30', end: '08:30', locationId: 'dorm_hub', activity: '在宿舍房间整理床铺、准备早饭' },
          { start: '08:30', end: '09:15', locationId: 'water_room', activity: '去水房多接一壶热水，准备送去 304' },
          { start: '09:15', end: '11:00', locationId: 'dorm_304', activity: '去 304 帮莉娜照应艾琳' },
          { start: '11:00', end: '11:30', locationId: 'corridor_dorm', activity: '端着热水与布巾经过走廊往返 304' },
          { start: '11:30', end: '12:30', locationId: 'dorm_hall', activity: '在大厅借炉子煮热餐，准备端去 304' },
          { start: '12:30', end: '14:00', locationId: 'dorm_hub', activity: '回宿舍吃饭休息' },
          { start: '14:00', end: '15:30', locationId: 'dorm_304', activity: '在 304 替莉娜守一会儿、搭把手' },
          { start: '15:30', end: '16:00', locationId: 'corridor_dorm', activity: '在走廊透口气，顺便收拾换下来的布巾' },
          { start: '16:00', end: '17:30', locationId: 'study_room', activity: '在自习室翻看笔记和旧书' },
          { start: '17:30', end: '18:30', locationId: 'dorm_hall', activity: '傍晚在大厅帮忙煮热餐' },
          { start: '18:30', end: '23:00', locationId: 'dorm_hub', activity: '在宿舍房间等你回来' },
        ],
      },
      {
        id: 'awake_daily',
        when: {
          all: [
            { hasFlag: 'noah_awake' },
            { npcStatus: 'noah', equals: 'normal' },
            { not: { npcRemoved: 'noah' } },
          ],
        },
        slots: [
          { start: '23:00', end: '06:30', locationId: 'dorm_hub', activity: '在宿舍房间休息' },
          { start: '06:30', end: '08:30', locationId: 'dorm_hub', activity: '在宿舍房间整理床铺与准备早饭' },
          { start: '08:30', end: '09:15', locationId: 'water_room', activity: '去水房接热水、洗漱收拾' },
          { start: '09:15', end: '11:30', locationId: 'study_room', activity: '在自习室翻看笔记和旧书' },
          { start: '11:30', end: '12:30', locationId: 'dorm_hall', activity: '在大厅借炉子试着煮饭、研究菜谱' },
          { start: '12:30', end: '15:30', locationId: 'dorm_hub', activity: '在宿舍房间里看手册和整理补给' },
          { start: '15:30', end: '16:00', locationId: 'corridor_dorm', activity: '在走廊慢慢走一圈透透气' },
          { start: '16:00', end: '17:30', locationId: 'study_room', activity: '在自习室研究菜谱与笔记' },
          { start: '17:30', end: '18:30', locationId: 'dorm_hall', activity: '傍晚在大厅帮忙煮热餐、顺便问问大家情况' },
          { start: '18:30', end: '23:00', locationId: 'dorm_hub', activity: '在宿舍房间等你回来' },
        ],
      },
    ],
    slots: [
      { start: '23:00', end: '06:30', locationId: 'dorm_hub', activity: '在寝室休息' },
      { start: '06:30', end: '23:00', locationId: 'dorm_hub', activity: '在宿舍房间里' },
    ],
  },
  descriptionKey: 'npc.noah.desc',
};

export default npc;
