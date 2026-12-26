import type { ExploreCardDefV2 } from './config';

const P = { label: '污染 ↑', tone: 'warn' } as const;
const H = { label: '生命 ↓', tone: 'warn' } as const;
const T = { label: '时间 ↑', tone: 'neutral' } as const;
const G = { label: '物资 +', tone: 'good' } as const;
const E = { label: '专属解', tone: 'good' } as const;

export const STORY_CARDS: ExploreCardDefV2[] = [
  /* ================= 阶段 1：结界衰减征兆卡（pool: foothold 通过动态插入） ================= */
  {
    id: 'evac_omen_frost',
    pool: 'story',
    kind: 'anomaly',
    tags: ['征兆', '阵眼'],
    weight: 0,
    title: '水房窗玻璃结了一层霜',
    body: '水房的窗玻璃内侧结了一层薄薄的白霜。现在的天根本不到结霜的时候——水房的女生伸手摸了摸玻璃，小声说冷。楼下阵眼的方向传来一阵很低的嗡鸣，随即又停了。',
    choices: [
      {
        id: 'check_hall',
        label: '去大厅看看阵眼灯的情况',
        previewTags: [T],
        effects: { resultText: '大厅灯座底下的魔纹暗了大半。有人突然开始发烧，二楼东侧已经拉起来隔离带。你回到屋里把能穿的衣服和干粮先理到了床边。', setFlags: ['omen_frost_seen'], timeMins: 15, pollution: 2 },
      },
      {
        id: 'pack_early',
        label: '回屋把要紧的物资先打包好',
        previewTags: [G],
        effects: { resultText: '你把最要紧的饮水、干粮和碎布料塞进背包侧袋，把重而不急用的东西单放在一边。做完这些，大厅的灯又闪了一下。', setFlags: ['omen_frost_seen'], timeMins: 15 },
      },
    ],
  },
  {
    id: 'evac_omen_flicker',
    pool: 'story',
    kind: 'anomaly',
    tags: ['征兆', '阵眼'],
    weight: 0,
    title: '魔石灯闪烁得越来越厉害',
    body: '楼道里的魔石灯连着暗了三回，每一回都比上一回黑得更久。走廊里有人在吵架，骂灰雾，也有人抱着被子往有灯的房间挤。霍尔老师提着一盏手提魔石灯从走廊穿过去，提醒大家趁白天多收拾能带走的东西。',
    choices: [
      {
        id: 'listen_horl',
        label: '上前问霍尔老师阵眼还能撑多久',
        previewTags: [T, { label: '撤离预告', tone: 'warn' }],
        effects: { resultText: '「宿舍阵眼正在变弱，撑不了几天了。」霍尔老师停下脚步，声音压得很稳，「这两天别往远处跑，背包别解下来。真到了要动的时候，听铃声，跟着我走。」', setFlags: ['omen_flicker_seen', 'horl_warned_evac'], timeMins: 10 },
      },
      {
        id: 'check_gear',
        label: '回屋检查随身武器和外套耐久',
        previewTags: [{ label: '整备准备', tone: 'good' }],
        effects: { resultText: '你把手头的东西都摊开在床上看了一遍，把能用细线加固的地方先缠紧。楼道里的灯又在闪了。', setFlags: ['omen_flicker_seen'], timeMins: 15, hunger: -2 },
      },
    ],
  },

  /* ================= 阶段 2：大厅说明与最终打包整备 ================= */
  {
    id: 'evac_hall_briefing',
    pool: 'story',
    kind: 'landmark',
    tags: ['撤离', '说明'],
    weight: 0,
    title: '大厅里的集合说明',
    body: '「宿舍阵眼正在变弱，撑不了几天了。今晚之前必须出发，路线经过校园后门去往南侧旧街区。」霍尔老师站在长桌旁，用炭笔在墙上画着路线。薇拉老师在另一边清点还能走动的学生。长桌一角已经摆上了不少人自愿留下的多余食物和水。',
    choices: [
      {
        id: 'start_packing',
        label: '领过任务，去做最终打包整备',
        previewTags: [{ label: '进入打包整备', tone: 'good' }],
        effects: { resultText: '你挤出人群回到自己那张床边，把摊开的装备、工具与背包全部铺开。出发前最后一点时间，全都由你自己分配。', advanceEvacStage: 3, timeMins: 5 },
      },
      {
        id: 'leave_supplies',
        label: '先把包里多余的食物和水放到大厅桌上',
        previewTags: [{ label: '放下补给', tone: 'good' }, { label: '同学感激', tone: 'good' }],
        condition: { itemId: 'rations', consumeItems: [{ itemId: 'rations', count: 1 }] },
        effects: { resultText: '你把一包干粮和两瓶水放到了大厅的长桌上，什么也没说。旁边一位抱着空布袋的男生朝你深深点了点头，转身把一轴备用的粗麻绳塞进你手里。', loot: [{ itemId: 'mat_tape', count: 1 }], npcAttitude: { npcId: 'lina', delta: 2 }, timeMins: 5, setFlags: ['evac_shared_table'] },
      },
    ],
  },

  /* ================= 阶段 3：撤离遇袭与冲散（4 张连续高张力卡） ================= */
  {
    id: 'evac_run_1_leave',
    pool: 'story',
    kind: 'event',
    tags: ['撤离', '离楼'],
    weight: 0,
    title: '离楼 · 寂静与脚步声',
    body: '大门开了。队伍压低声音走进灰雾里，没有一个人敢点灯，只有最前头霍尔老师手里提着一盏蒙了黑布罩的微光灯。鞋底踩在碎石子上的声音被放到极轻——突然，队伍末尾有人转身时背包撞上了门廊堆着的铁桶，哐当一声脆响在夜里传出老远！队伍一下乱了半步，诺亚在你身旁轻轻晃了一下。',
    choices: [
      {
        id: 'keep_order',
        label: '压低声音喝住慌乱，维持队伍顺序',
        previewTags: [{ label: '稳住队伍', tone: 'good' }],
        effects: { resultText: '「别跑！跟上前面的人！」你压着嗓子喊了一句。旁边的男生被你提醒得僵在原地，硬生生稳住了脚步，队伍重新收拢起来。前方霍尔老师回头看了你一眼，抬手示意继续走。', advanceEvacStage: 4, pollution: 3, timeMins: 5 },
      },
      {
        id: 'help_lagging',
        label: '回头帮扶差点摔倒的落后同学',
        previewTags: [H, { label: '善意援手', tone: 'good' }],
        effects: { resultText: '你回身一把拽住那个背包散开的女生，帮着她把背带提起来推回队伍里。她跑起来还是踉跄，但总算没掉队。你自己的小腿在碎石上磕了一下。', advanceEvacStage: 4, hp: -4, npcAttitude: { npcId: 'horl', delta: 2 }, timeMins: 5 },
      },
      {
        id: 'steady_noah',
        label: '先稳住身旁状态偏弱的诺亚',
        previewTags: [{ label: '诺亚同行', tone: 'good' }, { label: '诺亚对你的态度 ↑', tone: 'good' }],
        condition: { requiresNoahAwake: true },
        effects: { resultText: '你一把攥住诺亚的手腕把他拉到墙根内侧，用肩膀替他挡住挤过来的人潮。他呼吸有点急，反手握住了你的手指，低声说「我没事，别松手」。混乱的队伍从你们身边涌了过去。', advanceEvacStage: 4, noahAttitudeDelta: 3, timeMins: 5 },
      },
    ],
  },
  {
    id: 'evac_run_2_light',
    pool: 'story',
    kind: 'anomaly',
    tags: ['撤离', '暴露'],
    weight: 0,
    title: '暴露 · 过于刺眼的微光',
    body: '前面的老师撤去了灯罩——黑雾里亮起大片刺眼的暖白光，几十个人的阵眼法术信号同时在夜色里撑开，像在黑布上点起了一把火。灰雾深处顿时响起成片的低吼，东、西两侧的雾里都有密密麻麻的影子朝灯光的方向围拢过来！',
    choices: [
      {
        id: 'use_fog_map',
        label: '亮出校园周边雾潮草图，带队提前避开侧翼包抄',
        previewTags: [E, { label: '无损伤规避', tone: 'good' }],
        condition: { requiresFlag: 'has_fog_tide_map' },
        effects: { resultText: '你一把扯开那张雾潮草图塞到霍尔老师眼前，指着西侧那条低雾支路！「这边！东边的雾流是往我们这儿灌的，走西边逆着雾流！」霍尔老师只扫了一眼立刻改口下令改道。队伍贴着西侧窄巷滑出去，硬生生避开了两翼围拢的兽群！', advanceEvacStage: 5, timeMins: 8 },
      },
      {
        id: 'use_sewer_map',
        label: '亮出地下排水渠道草图，指向排洪坡道',
        previewTags: [E, { label: '无损伤规避', tone: 'good' }],
        condition: { requiresFlag: 'has_sewer_map' },
        effects: { resultText: '你展开从炉房刮下来的排水渠道草图，用袖子挡住风指给霍尔老师看：「下面这条排洪渠直通后门，口子在左边三十步！」老师当机立断带队伍转向排洪坡道口，头顶上传来兽群扑空撞在墙上的闷响。', advanceEvacStage: 5, timeMins: 8 },
      },
      {
        id: 'high_watch_detour',
        label: '凭高处观望的习惯抢占上风口石阶',
        previewTags: [E, { label: '安全绕行', tone: 'good' }],
        condition: { traitId: 'high_watch' },
        effects: { resultText: '你凭高处的风向习惯一把拽住诺亚，带头攀上右侧半塌的石阶高台。冷风在高处把灰雾吹得稀薄，那些贴着地面扑来的影子全涌向了低处的街道。你们从高处窄脊硬生生绕出了包围圈！', advanceEvacStage: 5, pollution: 3, timeMins: 10 },
      },
      {
        id: 'shield_ward',
        label: '张开光耀护幕顶着灯光往前冲',
        previewTags: [E, { label: '正面突围', tone: 'warn' }],
        condition: { equippedSpellId: 'radiant_ward' },
        effects: { resultText: '你在身前撑开光耀护幕，拽着诺亚往缺口里猛冲。光幕替你挡下了侧面扑来的第一次撕咬，手臂被震得发麻，但你和诺亚都没被卷进兽群中心。', advanceEvacStage: 5, mp: -7, hp: -4, timeMins: 8 },
      },
      {
        id: 'brave_fog',
        label: '拽紧诺亚闷头往雾最薄的缺口跑',
        previewTags: [P, H],
        effects: { resultText: '你来不及细想，闭着眼拽紧诺亚往两条灰影之间的空隙猛冲。浓雾糊住了眼睛，什么东西擦着你的肩膀撞了过去——你和诺亚被巨大的冲力硬生生撞散出了主队列！', advanceEvacStage: 5, hp: -10, pollution: 12, timeMins: 6 },
      },
    ],
  },
  {
    id: 'evac_run_3_split',
    pool: 'story',
    kind: 'event',
    tags: ['撤离', '分流'],
    weight: 0,
    title: '分流 · 断后的指令',
    body: '「散开！各自往两侧撤——别挤在一起点灯！」霍尔老师的喊声被一声沉重的撞击打断。两侧灰雾里扑出的雾蚀兽群撞翻了领头的担架，老师们反手凝起法术迎了上去，暖白的光团和灰影绞在一起。原本的队伍彻底散了，人群像被风吹散的火星各自扎进巷子。身旁有人摔掉了一只铁箱，里面滚出备用锚灯零件和干粮袋。',
    choices: [
      {
        id: 'drain_slope',
        label: '扑进路边的排水坡道',
        previewTags: [P, { label: '直奔低洼死角', tone: 'good' }],
        effects: { resultText: '你想起所有老城区的地下排水口都在低处，一把拉着诺亚滑下湿滑的排水坡道。头顶上的喊杀声和兽吼声立刻闷了下去，只剩铁栅栏外模糊的回音。', advanceEvacStage: 6, pollution: 6, timeMins: 5 },
      },
      {
        id: 'rush_side_gate',
        label: '顶着浓雾朝校园侧门方向冲',
        previewTags: [H, P],
        effects: { resultText: '你护住头脸朝侧门方向狂奔，浓雾浓得像水一样往肺里灌。跑过一道塌墙时有什么重重撞了你的肩膀，你咬牙没停——再抬头时，四周已经一个熟人都没有了。', advanceEvacStage: 6, hp: -8, pollution: 14, timeMins: 6 },
      },
      {
        id: 'go_back_loot',
        label: '短暂折返抢回跌落的锚灯备用件与物资',
        previewTags: [G, H, { label: '冒险折返', tone: 'warn' }],
        effects: { resultText: '你猛地刹住脚折返回去，从泥水里把那袋铁零件和干粮死死塞进包里，后背立刻挨了一下碎石砸击。当你再抬头想找回刚才的方向，四周除了灰雾和喊声，什么都没有了。', advanceEvacStage: 6, loot: [{ itemId: 'stone_shard', count: 3 }, { itemId: 'rations', count: 2 }, { itemId: 'mat_metal', count: 2 }], hp: -12, pollution: 12, timeMins: 8 },
      },
    ],
  },
  {
    id: 'evac_run_4_lost',
    pool: 'story',
    kind: 'landmark',
    tags: ['撤离', '失散'],
    weight: 0,
    title: '失散 · 只剩两个人的回声',
    body: '灰雾把喊叫声和背影一口口吞了下去。你喊了几声霍尔老师，又喊了莉娜的名字，回应你的只有自己撞在石壁上的回声，还有贴着耳边流过的风声。诺亚紧紧跟在你身后半步，呼吸又轻又急。正前方，一股微弱却稳定的冷风正从一道被塌石半掩着的黑黢黢洞口往外吹——里面有细微的水声，是活的空气。',
    choices: [
      {
        id: 'enter_drain',
        label: '带着诺亚顺着气流跌进那处隐蔽洞口',
        previewTags: [{ label: '进入流亡期', tone: 'good' }],
        effects: { resultText: '你侧身挤开挡在洞口的两块松砖，拉着诺亚钻进狭窄的石道，顺着斜坡滑进了一间拱顶低矮的旧排水石室。外面的脚步声和吼声被厚厚的湿石壁挡在了头顶。这里灰雾稀薄得几乎看不见——你们活下来了，但得在这里重新想办法。', advanceEvacStage: 7, gotoNodeId: 'exile_drain_room', timeMins: 10 },
      },
      {
        id: 'calm_noah_first',
        label: '先抱住诺亚缓一口气再进洞',
        previewTags: [{ label: '诺亚对你的态度 ↑', tone: 'good' }, { label: '进入流亡期', tone: 'good' }],
        effects: { resultText: '你停下来把诺亚揽进怀里抱了几秒，能感觉到他在轻轻发抖。「没事了，先跟我进去。」你拍着他的背把他带进洞口，侧身挤过塌石滑进那间隐蔽的旧排水石室。外面所有的声音一下子远了。', loot: [{ itemId: 'anchor_lamp', count: 1 }], noahAttitudeDelta: 3, advanceEvacStage: 7, gotoNodeId: 'exile_drain_room', timeMins: 15 },
      },
    ],
  },
];
