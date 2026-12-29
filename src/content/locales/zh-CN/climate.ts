import type { LocaleTree } from '../../../core/i18n';

const messages = {
  temperature: '{value}°C',
  topbar: '{weather} · {temperature}',
  list_separator: '、',
  weather: {
    fair: '晴间多云',
    overcast: '阴天',
    rain: '小雨',
    wind: '有风',
  },
  stage: {
    normal: '正常',
    chilly: '发冷',
    cold: '受寒',
    very_cold: '明显受寒',
  },
  exposure: {
    indoor: '室内 · 有遮蔽',
    outdoor: '室外 · 暴露',
  },
  clothing: {
    sufficient: '覆盖完整',
    insufficient: '覆盖不足',
    no_missing_areas: '无',
  },
  area: {
    torso: '躯干',
    legs: '腿部',
    feet: '足部',
  },
  damage: {
    none: '无惩罚',
    reduced: '-{percent}%',
  },
  detail: {
    type: '气候',
    title: '气候与体温',
    open: '查看气候与体温详情',
    body_temperature: '体温',
    thermal_stage: '体温状态',
    weather: '天气',
    ambient_temperature: '环境温度',
    outdoor_temperature: '室外温度',
    exposure: '所处环境',
    clothing: '衣着',
    missing_areas: '衣着缺口',
    damage_modifier: '造成的伤害',
  },
  reminder: '体温状态：{stage} · 造成的伤害：{penalty}',
} satisfies LocaleTree;

export default messages;
