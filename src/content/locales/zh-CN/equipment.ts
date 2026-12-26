import type { LocaleTree } from '../../../core/i18n';

/**
 * 装备 / 稀有度 / 诺亚的包 / 礼盒定稿文案（命名空间 equipment.*）。
 * 物品名称与简介逐字采用定稿文案，严禁改写或加入上帝视角数值词。
 */
const messages = {
  rarity: {
    common: "普通",
    practical: "实用",
    rare: "稀有",
    unique: "唯一",
  },
  slot: {
    hand: "手持",
    backpack: "背包",
    outerwear: "外套",
    top: "上装",
    bottom: "下装",
    shoes: "鞋履",
    accessory: "配饰",
  },
  kind: {
    gift: "礼物",
  },
  items: {
    equip_uniform_coat: {
      name: "奥兰大学校服外套",
      desc: "奥兰大学配发的深灰色毛呢校服外套，面料偏厚，能稍微挡一点风和灰雾。",
    },
    equip_uniform_shirt: {
      name: "白色校服衬衫",
      desc: "奥兰大学配发的白色校服衬衫。",
    },
    equip_uniform_pants: {
      name: "奥兰大学校服长裤",
      desc: "奥兰大学配发的深灰色校服长裤。",
    },
    equip_uniform_shoes: {
      name: "普通学生皮鞋",
      desc: "奥兰大学配发的普通学生皮鞋。",
    },
    equip_noah_bag: {
      name: "诺亚的包",
      desc: "一只浅米色的帆布斜挎包，包带有些旧，侧面挂着一枚褪了色的小布偶挂件。背在肩上意外地轻巧。",
    },
    noah_bag_transformed: {
      name: "提包",
      desc: "曾经有另一个主人。",
    },
    item_wrapped_dress_box: {
      name: "系着丝带的服装礼盒",
      desc: "一只保存完好的扁平纸盒，外面系着暗色丝带，盒面印着校外商业街一家女装店的商标，拆封条还没动过。",
    },
  },
  ui: {
    wearing_title: "当前穿戴",
    wearing_count: "{used} / {total}",
    empty_slots: "空位",
    equip: "装备",
    unequip: "卸下",
    durability: "{current}/{max}",
    empty_slot: "空",
    bag_unequipped_hint: "未装备 · 内含 {count} 件",
    bag_occupied_badge: "包内占用",
    bag_put_in: "放入",
    bag_to_storage: "存入",
    bag_from_storage: "取出",
    barter_sold_out: "已换完",
    barter_limit_once: "限 1 次",
    barter_holdings: "持有材料：",
    barter_btn_ok: "交换",
    barter_btn_short: "不足",
    barter_btn_done: "已换",
    err_unequip_no_space: "随身空间不足，无法卸下",
    err_no_space: "随身空间不足",
    bag_full: "包内空间不足",
    err_target_full: "目标空间不足",
    drag_whole: "整组",
    drag_single: "单个",
    drag_split: "拆分",
    split_confirm: "确认",
    split_cancel: "取消",
    split_minus: "-",
    split_plus: "+",
    equipment_slot_title: "装备栏位",
    stats_defense: "防御 {value}",
    stats_attack: "攻击 {value}",
    stats_anti_corruption: "抗雾蚀 {value}%",
    stats_extra_slots: "额外栏位 {value}",
    stats_weight_reduction: "包内减重 {value}%",
  },
  gift: {
    title: "赠送礼物",
    empty: "背包里没有可以赠送的礼物",
    give: "赠送",
    gift_accepted: "诺亚收下了礼物。",
    gift_box_1: "我把手里那个系着丝带的纸盒递了过去。",
    gift_box_2: "诺亚愣了一下，接过盒子轻轻晃了晃，抬起头笑了起来：「给我的吗？……这阵子外面乱成这样，居然还能收到包得这么整齐的礼物。」",
    gift_box_3: "他没有当场拆开，只是小心翼翼地把盒子放到了自己床头的包旁边，又冲我弯了弯眼睛：「谢谢，我会好好收着的。」",
    gift_morning_1: "第二天早上醒来，天光透过窗帘缝落进屋里。我揉着眼睛坐起身，一转头，整个人彻底清醒了。",
    gift_morning_2: "诺亚正站在窗边整理袖口。身上不是平时那件宽大的毛衣，而是昨天那个礼盒里装的裙装——浅色百褶裙配着素净的针织开衫，穿在他身上居然一点也不违和。",
    gift_morning_3: "「……你居然真的穿上了？」我盯着他看了两秒，一时没反应过来。",
    gift_morning_4: "诺亚闻言转过身，耳尖一下子红透了，手足无措地扯了扯裙摆，声音越说越小：「毕、毕竟是你专门找来送我的……昨天都已经收下了，不穿的话，总觉得不太合适……」",
    gift_morning_5: "他说完低着头不敢看我，手指紧紧攥着衣角，像是生怕我会笑出来。",
  },
  note: {
    lina_dress_box: "莉娜灾变前在快递点顺手带回的无主包裹",
  },
  sleep: {
    until_morning: "睡到第二天清晨",
    morning_log: "一觉睡到天亮，精神好了不少。",
  },
} satisfies LocaleTree;

export default messages;
