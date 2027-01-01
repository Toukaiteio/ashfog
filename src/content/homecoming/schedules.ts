import type { NpcSchedule, NpcScheduleRule, NpcScheduleSlot } from '../../core/npc/types';

const slot = (start: string, end: string, locationId: string, activity: string): NpcScheduleSlot => ({ start, end, locationId, activity });

export const MIRA_SCHEDULE: NpcSchedule = {
  sleepTime: '22:30', wakeTime: '06:30',
  slots: [
    slot('22:30', '06:30', 'senior_dorm_room', '回高年级寝室睡觉'),
    slot('06:30', '08:00', 'dorm_hall', '吃早饭，核对今天要修的灯'),
    slot('08:00', '11:30', 'campus_lecture_hall', '整理示范教具，帮人核对接线'),
    slot('11:30', '13:00', 'dorm_hall', '吃午饭，休息一会儿'),
    slot('13:00', '17:00', 'region_shed_yard', '在后勤棚屋修理独立供魔的小灯'),
    slot('17:00', '18:00', 'dorm_hall', '吃晚饭，交还借用的工具'),
    slot('18:00', '20:00', 'region_study_room', '抄录维修方法，准备第二天的材料单'),
    slot('20:00', '22:30', 'senior_dorm_room', '洗漱，整理自己的衣物和课本'),
  ],
};

export const ROWAN_SCHEDULE: NpcSchedule = {
  sleepTime: '22:00', wakeTime: '07:00',
  priorities: [{ id: 'recover_before_brew', when: { not: { hasFlag: 'campus_brew' } }, slots: [
    slot('22:00', '07:00', 'clinic_patient_room', '在校医室留观的床位休息'),
    slot('07:00', '19:00', 'region_clinic_wing', '留在校医室附近休息，等候取药'),
    slot('19:00', '22:00', 'clinic_patient_room', '按医嘱减少活动，准备睡觉'),
  ] }],
  slots: [
    slot('22:00', '07:00', 'senior_dorm_room', '回寝室休息'),
    slot('07:00', '08:30', 'dorm_hall', '吃早饭，核对运送物资的名单'),
    slot('08:30', '11:30', 'region_clinic_wing', '取药，送回空瓶，帮忙贴标签'),
    slot('11:30', '13:00', 'dorm_hall', '吃午饭，按时服药'),
    slot('13:00', '17:00', 'oran_south_gate', '帮忙登记护送队和交接轻便物资'),
    slot('17:00', '19:00', 'dorm_hall', '吃晚饭，把当天的名单交给值班老师'),
    slot('19:00', '22:00', 'senior_dorm_room', '整理随身的药，洗漱休息'),
  ],
};

export const MOTHER_SCHEDULE: NpcSchedule = {
  sleepTime: '22:00', wakeTime: '06:30',
  priorities: [{ id: 'wait_for_family', when: { not: { hasFlag: 'family_reunited' } }, slots: [slot('00:00', '00:00', 'poplar_home', '守在家里，和邻居互相照应，等孩子的消息')] }],
  slots: [
    slot('22:00', '06:30', 'parents_room', '在家里的卧室休息'),
    slot('06:30', '09:00', 'poplar_home', '做早饭，整理家里的备用灯和水壶'),
    slot('09:00', '11:30', 'poplar_library', '帮暂住的人缝补衣服，代邻居领东西'),
    slot('11:30', '14:00', 'poplar_home', '回家做午饭，午间休息'),
    slot('14:00', '16:30', 'poplar_library', '轮班照应老人和孩子'),
    slot('16:30', '22:00', 'poplar_home', '准备晚饭，洗衣收拾，留意家人有没有回来'),
  ],
};

export const FATHER_SCHEDULE: NpcSchedule = {
  sleepTime: '22:30', wakeTime: '06:30',
  priorities: [{ id: 'wait_for_family', when: { not: { hasFlag: 'family_reunited' } }, slots: [slot('00:00', '00:00', 'poplar_home', '维护家里的独立灯，与邻居互相报平安')] }],
  slots: [
    slot('22:30', '06:30', 'parents_room', '在家里的卧室休息'),
    slot('06:30', '09:00', 'poplar_home', '吃早饭，检查备用灯和院门'),
    slot('09:00', '11:30', 'poplar_market', '帮镇民整理旧灯和维修材料'),
    slot('11:30', '14:00', 'poplar_home', '回家吃饭，午间歇息'),
    slot('14:00', '17:00', 'poplar_academy', '对照街道记录帮忙检修，不擅自开总闸'),
    slot('17:00', '22:30', 'poplar_home', '吃晚饭，把白天查过的线路记在纸上'),
  ],
};

export const SELMA_SCHEDULE: NpcSchedule = {
  sleepTime: '22:00', wakeTime: '06:30',
  slots: [
    slot('22:00', '06:30', 'library_rest_room', '把登记工作交给夜班，在图书馆里间睡觉'),
    slot('06:30', '07:30', 'poplar_library', '和值夜班的人交接，吃早饭'),
    slot('07:30', '11:30', 'poplar_library', '登记借宿的镇民，整理停魔前的值班记录'),
    slot('11:30', '13:00', 'poplar_market', '领取午饭，核对图书馆所需的物资'),
    slot('13:00', '17:30', 'poplar_library', '安排轮班，记录修屋和寻人的请求'),
    slot('17:30', '18:30', 'poplar_market', '吃晚饭，交接晚上的领粮名单'),
    slot('18:30', '22:00', 'poplar_library', '整理记录，与接晚班的人逐项交接'),
  ],
};

export const NOAH_HOMECOMING_RULES: NpcScheduleRule[] = [
  { id: 'home_in_qinghe', when: { all: [{ hasFlag: 'noah_homeward' }, { not: { hasFlag: 'noah_rejoined' } }] }, slots: [
    slot('23:00', '06:30', 'noah_family_room', '在青河镇家里的房间睡觉'),
    slot('06:30', '23:00', 'qinghe_town', '留在河边街的家里，帮父母收拾，等待朋友的消息'),
  ] },
  { id: 'prepare_homecoming', when: { all: [{ hasFlag: 'homecoming_planned' }, { not: { hasFlag: 'homecoming_departed' } }, { hasFlag: 'noah_awake' }, { npcStatus: 'noah', equals: 'normal' }] }, slots: [
    slot('23:00', '06:00', 'dorm_hub', '提前收好返乡的行李，回寝室睡觉'),
    slot('06:00', '10:00', 'oran_south_gate', '为返乡提早起床，在南门等候一起出发'),
    slot('10:00', '18:30', 'dorm_hub', '错过清晨队伍，回寝室准备第二天的水和干粮'),
    slot('18:30', '23:00', 'dorm_hub', '吃晚饭，核对给家里留的地址'),
  ] },
];

export const HORL_RESTORED_RULE: NpcScheduleRule = { id: 'campus_teaching_and_maintenance', when: { hasFlag: 'campus_restored' }, slots: [
  slot('00:00', '06:00', 'dorm_keeper', '把夜间巡视交给轮班人员，在值班室休息'),
  slot('06:00', '09:00', 'dorm_hall', '吃早饭，和宿舍值班的人核对情况'),
  slot('09:00', '11:30', 'magic_tower', '查看校园供魔装置，记录读数'),
  slot('11:30', '13:00', 'dorm_hall', '吃午饭，回答学生的维修问题'),
  slot('13:00', '15:30', 'campus_lecture_hall', '给临时课堂上课，检查教具'),
  slot('15:30', '20:00', 'dorm_hall', '安排值班和工具借还，吃晚饭'),
  slot('20:00', '00:00', 'dorm_keeper', '整理检修记录，间歇休息'),
] };

export const VERA_RESTORED_RULE: NpcScheduleRule = { id: 'campus_clinic_rounds', when: { hasFlag: 'campus_restored' }, slots: [
  slot('23:00', '06:30', 'clinic_rest', '把夜班交接好，在值班室睡觉'),
  slot('06:30', '09:00', 'dorm_hall', '吃早饭，查看宿舍里的留观学生'),
  slot('09:00', '11:30', 'region_clinic_wing', '在校医室配药，检查恢复情况'),
  slot('11:30', '13:00', 'dorm_hall', '吃午饭，收取学生带回的药材'),
  slot('13:00', '17:00', 'region_clinic_wing', '坐诊，给准备出行的人检查伤口'),
  slot('17:00', '19:00', 'dorm_hall', '吃晚饭，处理宿舍的日常换药'),
  slot('19:00', '23:00', 'clinic_rest', '整理药品记录，与夜班交接'),
] };
