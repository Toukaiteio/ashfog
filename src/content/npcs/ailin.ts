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
    priorities: [
      { id: 'coma_bed_rest', when: { npcStatus: 'ailin', equals: 'coma' }, slots: [
        { start: '00:00', end: '00:00', locationId: 'dorm_304', activity: '昏迷中，留在 304 寝室接受照护' },
      ] },
      { id: 'recover_after_rescue', when: { all: [{ hasFlag: 'lina_ailin_stage', equals: 'completed' }, { not: { hasFlag: 'campus_restored' } }] }, slots: [
        { start: '22:30', end: '07:30', locationId: 'dorm_304', activity: '回 304 寝室睡觉' },
        { start: '07:30', end: '12:00', locationId: 'dorm_304', activity: '在寝室慢慢恢复体力，吃送来的早饭' },
        { start: '12:00', end: '13:00', locationId: 'dorm_hall', activity: '下楼吃午饭，和照应自己的同学见面' },
        { start: '13:00', end: '15:00', locationId: 'dorm_304', activity: '午睡休息，避免长时间活动' },
        { start: '15:00', end: '15:30', locationId: 'region_corridor_dorm', activity: '在走廊走一小圈，活动一下手脚' },
        { start: '15:30', end: '17:30', locationId: 'dorm_304', activity: '回寝室看书休息' },
        { start: '17:30', end: '18:30', locationId: 'dorm_hall', activity: '下楼吃晚饭' },
        { start: '18:30', end: '22:30', locationId: 'dorm_304', activity: '在寝室收拾衣物，准备休息' },
      ] },
      { id: 'restored_campus_daily', when: { hasFlag: 'campus_restored' }, slots: [
        { start: '22:30', end: '07:30', locationId: 'dorm_304', activity: '在 304 寝室睡觉' },
        { start: '07:30', end: '09:00', locationId: 'dorm_hall', activity: '吃早饭，和莉娜核对今天的安排' },
        { start: '09:00', end: '11:30', locationId: 'region_study_room', activity: '看书，整理停课期间的笔记' },
        { start: '11:30', end: '13:00', locationId: 'dorm_hall', activity: '吃午饭，歇一会儿' },
        { start: '13:00', end: '15:00', locationId: 'dorm_304', activity: '午间休息，给家里写待寄的信' },
        { start: '15:00', end: '17:00', locationId: 'campus_fountain', activity: '帮忙辨认和整理药圃的植物' },
        { start: '17:00', end: '19:00', locationId: 'dorm_hall', activity: '吃晚饭，帮忙整理领用记录' },
        { start: '19:00', end: '22:30', locationId: 'dorm_304', activity: '回寝室看书，洗漱休息' },
      ] },
    ],
    slots: [
      { start: '22:30', end: '07:30', locationId: 'dorm_304', activity: '在 304 寝室休息' },
      { start: '07:30', end: '22:30', locationId: 'dorm_hall', activity: '在宿舍楼大厅' },
    ],
  },
  descriptionKey: 'npc.ailin.desc',
};

export default npc;
