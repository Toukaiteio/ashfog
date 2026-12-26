import type { LocaleTree } from '../../../core/i18n';

/**
 * 任务（主线 / 支线 / NPC 委托）定稿文案。
 * 本文件无需手写命名空间前缀，加载器会按 ROOT_NAMESPACE_ALIASES 映射为 `quest.*`。
 */
const messages = {
  entries: {
    main_survive_campus: {
      title: "在灰雾中活下去",
      desc: "魔力塔的异变让整座校园被灰雾笼罩。先稳住状态，弄清楚外面的情况。",
    },
    side_care_noah: {
      title: "照看昏迷的诺亚",
      desc: "诺亚在雾里待了太久，现在还在昏迷。留在宿舍照看他，帮他慢慢缓过来。",
    },
    side_find_noah: {
      title: "寻找失联的诺亚",
      desc: "诺亚在灾变时失散在了中央广场附近。做好准备后，去广场那边找找看。",
    },
    side_find_noah_estranged: {
      title: "确认诺亚的下落",
      desc: "虽然之前闹得很不愉快，但灾变来得太突然，还是去宿舍楼大厅找老师和同学打听一下他有没有平安回来。",
    },
    side_vera_cure: {
      title: "收集清雾药剂材料",
      desc: "需要新鲜净化草 ×1（宿舍楼外围）、医用蒸馏水 ×1（校园小卖部）、纯净魔力结晶 ×1（教学楼走廊），凑齐后交给薇拉老师调配清雾药剂。",
    },
    npc_noah_notes: {
      title: "找回掉在走廊的课堂笔记",
      desc: "诺亚的课堂笔记掉在了教学楼走廊附近，等准备好后一起回去找找。",
    },
  },
} satisfies LocaleTree;

export default messages;
