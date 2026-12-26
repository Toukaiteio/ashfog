import type { LocaleTree } from '../../../core/i18n';

/**
 * 词条详情卡、分阶段图鉴（Codex）与提示条的文案。
 * 本文件无需手写命名空间前缀，加载器会按路径自动加上 `glossary.*`。
 */
const messages = {
  type: {
    loc: '地点',
    npc: '人物',
    goal: '线索',
    term: '概念',
    item: '物品',
  },
  card: {
    npc_status: '状态：{status}',
    npc_relation: '对你的态度：{relationship}',
    inventory: '背包持有：{count}',
  },
  toast: {
    new_entry: '新词条 · {name}',
    updated: '词条更新 · {name}',
    view_hint: '点击查看',
  },
  codex: {
    title: '图鉴',
    close: '关闭',
    back: '返回列表',
    empty: '尚未收录任何词条',
    filter_all: '全部',
    filter_npc: '人物',
    filter_loc: '地点',
    filter_term: '概念',
    filter_item: '物品',
    unread_tag: '新',
    npc_status_line: '{status}',
  },
  entries: {
    poplar_town: {
      title: '白杨镇',
      desc: '我从小长大的地方，我的父母在那里，我的同学与许多朋友都在那里。镇子并不大，但是充满了我幸福的回忆。',
    },
    oran_city: {
      title: '奥兰市',
      desc: '我大学所在的城市，远离家乡。充满了许多我没见过的新奇东西。城市很繁华，有很多人居住在这里。',
    },
    dorm_area: {
      title: '学生宿舍区',
      desc: '奥兰大学的宿舍，存放了一些我带来的个人用品。',
      stage_after_disaster: '灾变前我把随身带的行李、衣物和一些零碎用品都留在了宿舍里。如果雾还没把那边完全封死，回去或许能翻出点用得上的东西。',
    },
    central_plaza: {
      title: '中央广场',
      desc: '学校举行各种活动的地方。',
      stage_magic_tower_site: '广场正中矗立着奥兰市的魔力塔，平时总是聚满来往的学生。',
      stage_after_disaster: '魔力塔出事后，整片广场已经被浓重的灰雾彻底裹住了。诺亚最后也是在这里被雾吞没的。',
    },
    noah: {
      title: '诺亚',
      desc: '我在奥兰大学的室友，同样是新生。刚遇到他时，我差点以为他是个女生。',
      stage_close_friend: '他很照顾我也帮过我很多，是我非常要好的朋友。',
    },
    mana_card: {
      title: '魔导卡',
      desc: '用来存克朗的小卡片。',
    },
    magic_tower: {
      title: '魔力塔',
      desc: '矗立在奥兰大学中央广场的高塔，整座奥兰市的魔力中枢。平时塔顶的聚能环一直亮着淡蓝色的光，维系着城里的魔石设施。',
      stage_collapsed: '塔顶的聚能环在开学典礼前突然失控变红，紧接着裂开了口子，大股灰雾就是从那里喷涌出来的。',
    },
    ashfog: {
      title: '灰雾',
      desc: '魔力塔出事后从裂口涌出来的灰白色浓雾，进入后会浑身逐渐僵硬。',
    },
    ash_erosion: {
      title: '灰雾侵蚀',
      desc: '外面的灰雾带着很强的魔力侵蚀，在里面待久了会手脚发僵、意识模糊。',
    },
    locker_307: {
      title: '307 号储物柜便条',
      desc: '应急饼干藏在教学楼一楼 307 号柜，密码 0419，别让部长发现。',
    },
  },
} satisfies LocaleTree;

export default messages;
