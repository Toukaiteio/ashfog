import type { LocaleTree } from '../../../core/i18n';

/**
 * 限时目标文案（命名空间 objective.*）。
 */
const messages = {
  entries: {
    find_ailin: {
      title: '找到艾琳',
    },
  },
  timer: {
    remaining_days_hours: '剩余 {days} 天 {hours} 小时',
    remaining_hours_minutes: '剩余 {hours} 小时 {minutes} 分钟',
    remaining_minutes: '剩余 {minutes} 分钟',
    ending: '即将结束',
  },
  toast: {
    accepted: '限时目标 · {name}',
    completed: '限时目标完成 · {name}',
  },
} satisfies LocaleTree;

export default messages;
