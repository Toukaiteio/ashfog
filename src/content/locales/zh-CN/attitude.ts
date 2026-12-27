import type { LocaleTree } from '../../../core/i18n';

/**
 * 单向态度阶段系统文案（命名空间 attitude.*）。
 * 所有 UI 与日志一律以「态度 / 对你的态度」表述，严禁替玩家预设双向感情。
 * 定稿文案逐字录入，禁止自行扩写或改写。
 */
const messages = {
  label: '态度',
  title: '对你的态度',
  line: '{stage}',
  value: '{value}',
  stages: {
    stranger: '陌生',
    acquaintance: '熟识',
    friend: '朋友',
    above_friend: '朋友之上',
    like: '喜欢',
    adore: '爱慕',
  },
  cap_hint: {
    cap_friend_60: '{name}对你的态度产生了微妙的变化。',
    cap_like_95: '{name}对你的态度：现在视你为重要之人。',
    cap_above_70: '{name}对你的态度产生了微妙的变化。',
  },
  stage_change: '[ {name}对你的态度产生了微妙的变化 ]',
  deep_talk: {
    choice: '入夜后的长谈与共餐',
    log_1:
      '外面的浓雾敲打着玻璃窗，屋里的魔石灯亮着微弱的暖光。我把留着的好东西分了一半给诺亚，两人在床边断断续续地聊了很久，从以前的学校一直聊到灾变后的打算。',
    log_2: '临睡前，诺亚把空盒子收好，轻声说了句晚安，神色比白天放松了不少。',
    unlock_1:
      '说完话的时候屋里安静了一瞬。诺亚低头整理着袖口，沉默了两秒才抬头看向我，眼神比平时多了几分说不清的认真。',
    unlock_2: '「……总觉得只要和你待在一起，哪怕外面一直是这副样子，好像也没那么让人害怕了。」',
  },
  reason: {
    night: '入夜',
  },
} satisfies LocaleTree;

export default messages;
