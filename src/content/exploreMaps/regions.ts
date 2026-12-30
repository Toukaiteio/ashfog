import type { RegionMapConfig } from '../../core/systems/exploreMapTypes';

export const REGION_MAP_CONFIGS: Record<string, RegionMapConfig> = {
  dorm_outskirts: {
    layout: 'outdoor_loop',
    ambientLabels: ['宿舍楼后门', '石板岔口', '应急灯柱', '低矮围墙', '干涸水沟', '灌木暗径', '通往小卖部'],
  },
  campus_shop: {
    layout: 'rooms',
    ambientLabels: ['正门卷帘', '货架北排', '货架南排', '收银柜台', '冷柜拐角', '侧门寄件角', '后窗窄巷'],
  },
  teaching_corridor: {
    layout: 'corridor',
    ambientLabels: ['东侧楼梯井', '一楼门厅', '公示栏壁', '应急灯座', '西窗长廊', '后门玄关', '通往二楼'],
  },
  corridor_dorm: {
    layout: 'corridor',
    ambientLabels: ['楼道口', '二楼拐角', '晾衣过道', '灭火器龛', '西侧阳台门', '三楼梯口', '304 门前'],
  },
  keeper_room: {
    layout: 'rooms',
    ambientLabels: ['值班窗口', '登记木台', '信件格墙', '钥匙挂板', '失物架角', '里间布帘', '备用灯柜'],
  },
  boiler_room: {
    layout: 'basement',
    ambientLabels: ['下行铁梯', '主炉台旁', '煤灰通道', '主排水管', '压力阀口', '配电墙角', '砖砌暗井'],
  },
  study_room: {
    layout: 'aisle',
    ambientLabels: ['自习入口', '西排长桌', '东排长桌', '靠窗书架', '旧刊木柜', '阅读灯柱', '后排黑板'],
  },
  rooftop: {
    layout: 'terrace',
    ambientLabels: ['铁门出口', '护栏西角', '蓄水池沿', '通风管群', '护栏北边', '观测平台', '避雷铁杆'],
  },
  shed_yard: {
    layout: 'outdoor_loop',
    ambientLabels: ['院门栅栏', '雨棚前坪', '工具木架', '油布堆边', '排水明沟', '旧车辙路', '后墙豁口'],
  },
  clinic_wing: {
    layout: 'rooms',
    ambientLabels: ['侧翼拱门', '候诊长椅', '药柜隔墙', '消毒水槽', '屏风病房', '碎玻璃道', '后院小门'],
  },
  bleachers: {
    layout: 'outdoor_loop',
    ambientLabels: ['看台阶口', '东段看台', '跑道边缘', '跳沙坑角', '器材库门', '球架阴影', '围网破口'],
  },
  back_lot: {
    layout: 'outdoor_loop',
    ambientLabels: ['荒草小口', '碎石土坎', '背风矮墙', '老槐树下', '泥脚印痕', '断砖坡地', '雾线边缘'],
  },
  water_room: {
    layout: 'aisle',
    ambientLabels: ['水房门槛', '北排水槽', '南排水槽', '晾衣铁丝', '旧拖把池', '地漏中轴', '雾窗角落'],
  },
  drain_stone_room: {
    layout: 'basement',
    ambientLabels: ['石阶入口', '暗渠桥板', '潮湿柱列', '渗水石壁', '通风窄缝', '补给石龛', '回水深池'],
  },
};
