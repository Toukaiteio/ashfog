import { describe, expect, it } from 'vitest';
import { createContentRegistry } from '../src/content';
import { richTextToPlain } from '../src/core/text/richTextParser';
import { prologueTimeMinutes } from '../src/core/defaults';
import { GameEngine, MemoryStorageAdapter, SaveManager } from '../src/core';
import { buildWorldMapGraph, canShowPersistentWorldMap, isFreeWorldMap } from '../src/core/systems/worldMap';
import { isGeneratedStory } from '../src/ui/AiStoryNotice';

const reg = createContentRegistry('zh-CN');
const rawDict = reg.i18n.getMessages('zh-CN');
// 序章正文允许为指定关键词包裹 [[...]] 标记，逐字校验统一对去标记后的可见文本执行
const dict: Record<string, string> = Object.fromEntries(
  Object.entries(rawDict).map(([k, v]) => [k, richTextToPlain(v)]),
);

describe('定稿序章剧本（逐字校验）', () => {
  it('包含定稿序章全部节点，场景标题与正文关键段落逐字一致', () => {
    const expectedTitles: Array<[string, string]> = [
      ['prologue_departure', '白杨镇'],
      ['prologue_station', '白杨镇车站'],
      ['prologue_train', '开往奥兰市的魔力列车'],
      ['prologue_oran_arrival', '奥兰市 · 奥兰站'],
      ['prologue_enrollment', '奥兰大学 · 新生报到'],
      ['prologue_dorm_meet', '奥兰大学 · 宿舍'],
      ['prologue_dorm_chat', '奥兰大学 · 宿舍'],
      ['prologue_day2_morning', '奥兰大学 · 宿舍'],
      ['prologue_plaza_incident', '奥兰大学 · 中央广场'],
      ['prologue_plaza_candy', '奥兰大学 · 中央广场'],
      ['prologue_day2_disaster', '奥兰大学 · 中央广场'],
      ['awaken_corridor', '奥兰大学 · 坍塌的走廊'],
    ];
    for (const [id, title] of expectedTitles) {
      const node = reg.nodes.get(id);
      expect(reg.t(node.titleKey), id).toBe(title);
    }

    expect(dict['prologue.node.prologue_departure.p1']).toBe('「知道了，你就放心吧，我已经能照顾好自己了。」');
    expect(dict['prologue.node.prologue_departure.p3']).toContain('收到录取通知那天，父母既松了一口气，也由衷地为我感到高兴。');
    expect(dict['prologue.node.prologue_station.p7']).toBe('「一共是 120 克朗，这是您的车票，请收好。」');
    expect(dict['prologue.node.prologue_station.p8']).toContain('那是用来存克朗的魔导卡');
    expect(dict['prologue.node.prologue_train.p4']).toContain('「魔力回路又波动了吗？」「大概是这节车厢的魔石快耗尽了吧。」');
    expect(dict['prologue.node.prologue_dorm_meet.p3']).toBe('我愣了一下，下意识往后退了半步，抬头又确认了一遍门上的号码牌——屋里的人身形纤细，微长的淡色头发垂在耳侧，五官清秀得过分，怎么看都像个女生。');
    expect(dict['prologue.node.prologue_dorm_meet.p5']).toBe('「门牌号应该没错吧？你就是我的室友吗？」');
    expect(dict['prologue.node.prologue_dorm_meet.p6']).toBe('声音虽然清亮，但确实是男生的声线。我这才松了口气，有些不好意思地点了点头。他似乎完全没察觉我刚才在纠结什么，很自然地伸手接过我手里最沉的那个布袋。');
    expect(dict['prologue.node.prologue_dorm_meet.p7']).toBe('「我叫诺亚，今天上午刚到的。外头挺冷的吧，你的手都冻红了，快进屋暖和一下。」');
    expect(dict['prologue.node.prologue_dorm_meet.p9']).toBe('「我想着你刚办完手续肯定顾不上吃饭，就顺手多买了些。对了，还没问你叫什么名字呢？」');
    expect(dict['prologue.node.prologue_dorm_chat.p1']).toBe('「{playerName}？很好听的名字，我记住了。」');
    expect(dict['prologue.node.prologue_dorm_chat.p4']).toBe('他把一杯热茶推到我手边，轻声补了一句：「以后在这边，如果有什么需要帮忙的地方，随时告诉我。我们互相照应吧。」');
    expect(dict['prologue.node.prologue_day2_disaster.a3']).toBe('「{playerName}，快跑！」诺亚抓紧我的手腕往教学楼方向冲，但一块崩落的石砖突然朝我头顶砸了下来——');
    expect(dict['prologue.node.prologue_day2_disaster.a6']).toBe('后脑重重磕在石阶上，意识彻底沉进了黑暗里。');
    expect(dict['prologue.node.awaken_corridor.p3']).toContain('那是诺亚的包。它掉在通往中央广场的破口附近');
  });

  it('节点 4 通过命名交互进入节点 5，且不包含旧版序章残留', () => {
    const meet = reg.nodes.get('prologue_dorm_meet');
    expect(meet.choices).toEqual([]);
    expect(meet.naming).toEqual({
      placeholderKey: 'ui.naming.placeholder',
      confirmKey: 'ui.naming.confirm',
      nextNodeId: 'prologue_dorm_chat',
      minLength: 1,
      maxLength: 12,
    });
    expect(reg.t(meet.naming!.placeholderKey)).toBe('输入你的名字');
    expect(reg.t(meet.naming!.confirmKey)).toBe('确认');
    expect(meet.onEnterEffects).toContainEqual({ type: 'setNpcMet', npcId: 'noah', met: true });

    expect(Object.keys(dict).some((k) => k.startsWith('prologue.node.prologue_0'))).toBe(false);
    expect(reg.startNodeId).toBe('prologue_departure');
  });

  it('宿舍互动与次日早晨选项文案逐字一致，互动项不直接跳转、支持重复筛选与休息推进', () => {
    expect(dict['prologue.node.prologue_departure.c_go']).toBe('前往售票处');
    expect(dict['prologue.node.prologue_station.c_board']).toBe('检票上车');
    expect(dict['prologue.node.prologue_train.c_arrive']).toBe('下车前往大学报到');
    expect(dict['prologue.node.prologue_dorm_chat.c_eat_bread']).toBe('吃掉诺亚递来的温热面包');
    expect(dict['prologue.node.prologue_dorm_chat.c_chat_town']).toBe('和诺亚聊起白杨镇和魔法学院的事');
    expect(dict['prologue.node.prologue_dorm_chat.c_ask_lamp']).toBe('询问诺亚那样反应的原因');
    expect(dict['prologue.node.prologue_dorm_chat.c_rest']).toBe('时间不早了，道声晚安准备休息');
    expect(dict['prologue.node.prologue_dorm_chat.log_bread_1']).toBe('我拿着诺亚刚才递过来的面包，道了谢，没有再多客气，将面包吃了下去。');
    expect(dict['prologue.node.prologue_dorm_chat.log_bread_2']).toBe('面包还带着刚出炉的余温与麦香，配着温水咽下去，把赶了一整天路的疲惫都消散了不少。');
    expect(dict['prologue.node.prologue_dorm_chat.log_town_1']).toBe('「虽然刚才已经说过一次了，不过再一次，我是{playerName}，从白杨镇来的，很高兴能认识你。」');
    expect(dict['prologue.node.prologue_dorm_chat.log_town_2']).toBe('「嗯！我叫诺亚，来自青河镇。白杨镇，我好像有听说过，是不是那里有个很有名的小图书馆，听说环境特别好？」');
    expect(dict['prologue.node.prologue_dorm_chat.log_town_3']).toBe('「对，镇上的魔法学院旁边确实有个小图书馆，平时很安静，我备考的时候经常去那里看书。」我点了点头，「不过其实白杨镇并不是多发达，就是个挺普通的小镇，车站也修得很朴素。今天坐那边的魔力列车过来，快到站的时候车厢里的魔石灯还突然闪了两下呢。」');
    expect(dict['prologue.node.prologue_dorm_chat.log_town_4']).toBe('诺亚听完愣了一下，露出有些意外的表情。');
    expect(dict['prologue.node.prologue_dorm_chat.log_ask_1']).toBe('「怎么了？你坐车来的时候也遇到什么事了吗？」我顺口问道。');
    expect(dict['prologue.node.prologue_dorm_chat.log_ask_2']).toBe('「嗯……我上午从青河镇坐列车过来的时候，快进奥兰市那会儿，车厢里的灯也忽然闪了两下。」诺亚想了想说道。');
    expect(dict['prologue.node.prologue_dorm_chat.log_ask_3']).toBe('「我们坐的也不是同一辆车，居然都碰上了。」');
    expect(dict['prologue.node.prologue_dorm_chat.log_ask_4']).toBe('「我们从不同的支线过来，不过进城前会经过同一段路呢。也许是那一带的供魔有点不稳吧，车上其他人好像也没怎么在意。」');
    expect(dict['prologue.node.prologue_dorm_chat.log_ask_5']).toBe('我点点头，也觉得多半只是碰巧，便没有再继续深入聊下去。');

    expect(dict['prologue.node.prologue_day2_morning.p1']).toBe('第二天一早，阳光从窗帘缝隙里照了进来。');
    expect(dict['prologue.node.prologue_day2_morning.p2']).toBe('我换好校服洗漱完，见诺亚还在书桌前整理他的斜挎包，桌上摆着干粮、水壶，还有几本刚领来的新生手册。');
    expect(dict['prologue.node.prologue_day2_morning.p3']).toBe('「早上好，{playerName}。」他回头朝我笑了笑，「你先去中央广场吧，我这边还有点东西没收拾完，弄好了马上就过去找你。」');
    expect(dict['prologue.node.prologue_day2_morning.p4']).toBe('「行，那我先过去占个位置。」');

    expect(dict['prologue.node.prologue_day2_disaster.p1']).toBe('没过多久，广场前方的魔法扩音阵亮了起来，开学典礼正式开始。');
    expect(dict['prologue.node.prologue_day2_disaster.p2']).toBe('站在高台上的校长清了清嗓子，笑着表示今天天气不错，自己只「简单讲三点」。结果光是为了铺垫第一点，他就从奥兰大学百年的建校历史讲到新时代魔法学徒的精神风貌，紧接着又把第一点细分成「三个坚持」和「四个牢记」，洋洋洒洒念了快二十分钟，连第二点的影儿都还没见着。');
    expect(dict['prologue.node.prologue_day2_disaster.p3']).toBe('太阳越晒越暖，台下的新生们早就站得东倒西歪，打哈欠的、偷偷晃腿的、低声叹气的混成一片。我揉了揉发酸的脚踝，暗自庆幸刚才没把「要开很久」当耳旁风。');
    expect(dict['prologue.node.prologue_day2_disaster.p4']).toBe('「……下面，我再重点强调一下第二点的第三个方面——」');
    expect(dict['prologue.node.prologue_day2_disaster.p5']).toBe('扩音阵里的声音突然刺耳地啸叫了一声，戛然而止。');
    expect(dict['prologue.node.prologue_day2_disaster.p6']).toBe('广场上的喧闹和抱怨瞬间矮了一截。');
    expect(dict['prologue.node.prologue_day2_disaster.p7']).toBe('我下意识抬起头。魔力塔顶端的淡蓝色光环，不知道什么时候变成了刺眼的暗红，发出一阵沉闷的、像是晶体快要崩裂的嗡鸣。紧接着，路边的魔石灯接二连三地碎裂，细碎的晶屑落了一地。');
    expect(dict['prologue.node.prologue_day2_disaster.a1']).toBe('「……怎么回事？」诺亚脸上的血色瞬间褪去。');
    expect(dict['prologue.node.prologue_day2_disaster.a2']).toBe('还没等任何人做出反应，魔力塔顶端传出一声震耳欲聋的巨响。大股浓重的灰白色雾气从塔身的裂口喷涌而出，贴着地面朝广场压了过来。人群瞬间炸开，尖叫声和脚步声乱成一团。');
    expect(dict['prologue.node.prologue_day2_disaster.a3']).toBe('「{playerName}，快跑！」诺亚抓紧我的手腕往教学楼方向冲，但一块崩落的石砖突然朝我头顶砸了下来——');
    expect(dict['prologue.node.prologue_day2_disaster.a4']).toBe('诺亚几乎是本能地猛推了我一把。我踉跄着躲开了砸落的碎石，可他自己却被慌乱的人流撞倒在地。');
    expect(dict['prologue.node.prologue_day2_disaster.a5']).toBe('下一秒，刺骨的寒意混着气浪从背后狠狠撞了过来。灰白色的雾墙瞬间吞没了广场，我最后看到的画面，是倒在石板上的诺亚朝我伸出的手，以及他迅速被灰雾淹没的身影。');
    expect(dict['prologue.node.prologue_day2_disaster.a6']).toBe('后脑重重磕在石阶上，意识彻底沉进了黑暗里。');
    expect(dict['prologue.node.prologue_day2_disaster.b1']).toBe('广场中央突然传来一声沉闷的巨响，脚下的石板跟着剧烈一震。');
    expect(dict['prologue.node.prologue_day2_disaster.b2']).toBe('远处中心魔力塔顶端的灯光猛地暗了下去，紧接着，大片厚重的灰白雾气顺着广场边缘翻涌过来，空气一下子变得又冷又沉。周围的人群瞬间乱作一团，喊声和脚步声混在一起。');
    expect(dict['prologue.node.prologue_day2_disaster.b3']).toBe('一股气浪混着碎石迎面扑过来，我下意识抬手护住头往旁边躲，脚下却被绊了一下，整个人重重摔进了旁边教学楼一楼的走廊里。后脑磕在冰冷的地砖上，眼前一黑，很快便没了意识。');
    expect(dict['prologue.node.prologue_day2_disaster.c_blackout']).toBe('……');
    expect(dict['prologue.node.awaken_corridor.c_save_noah']).toBe('冲进灰雾覆盖的中央广场，去寻找诺亚');
    expect(dict['prologue.node.awaken_corridor.c_take_bag']).toBe('先捡起诺亚掉落的小布包，在走廊里搜刮可用物资');
    expect(dict['prologue.node.awaken_corridor.c_retreat']).toBe('广场太危险了，趁灰雾还没封死退路，先撤回学生宿舍区');
    expect(dict['prologue.node.awaken_corridor.estranged_p1']).toBe('不知道昏迷了多久。醒来时，我正靠在教学楼一楼半塌的走廊墙根下，后脑一阵发闷地作痛。');
    expect(dict['prologue.node.awaken_corridor.estranged_p2']).toBe('窗外原本晴朗的天空已经彻底不见了，整座校园被厚重的灰雾死死裹住。走廊尽头那盏勉强完好的应急魔石灯正忽明忽暗地闪着，暂时把雾气挡在几步之外。');
    expect(dict['prologue.node.awaken_corridor.c_scavenge']).toBe('在走廊里搜刮可用物资');
    expect(dict['prologue.node.awaken_corridor.c_retreat_alone']).toBe('趁灰雾还没封死退路，先撤回学生宿舍区');

    const chat = reg.nodes.get('prologue_dorm_chat');
    expect(chat.choices.map((c) => c.id)).toEqual(['dorm_eat_bread', 'dorm_chat_town', 'dorm_chat_ask_lamp', 'dorm_rest']);
    for (const c of chat.choices.slice(0, 3)) {
      expect(c.effects.some((e) => e.type === 'gotoNode')).toBe(false);
    }

    const morning = reg.nodes.get('prologue_day2_morning');
    expect(morning.choices).toEqual([]);
    expect(reg.t(morning.guidanceKey!)).toBe('点击上方地图中的「中央广场」出发');
    expect(reg.t(morning.guidanceMobileKey!)).toBe('在底部「区域」中选择「中央广场」出发');
    expect(morning.world!.exits[0]).toMatchObject({
      targetNodeId: 'prologue_plaza_incident',
      statusKey: 'world.exitStatus.open',
    });
  });

  it('第二天早晨不设前进按钮，分开出发（不同行），由地图出口进入绊倒插曲', () => {
    const morning = reg.nodes.get('prologue_day2_morning');
    expect(morning.onEnterEffects).toContainEqual({ type: 'unlockHudModules', modules: ['map'] });
    expect(morning.onEnterEffects!.some((e) => e.type === 'setNpcCompanion')).toBe(false);

    const disaster = reg.nodes.get('prologue_day2_disaster');
    const choice = disaster.choices[0];
    expect(choice.hideEffectBadges).toBe(true);
    expect(choice.effects).toEqual([
      { type: 'feedback', kind: 'shake' },
      { type: 'blackout', duration: 2400 },
      { type: 'setNpcStatus', npcId: 'noah', status: 'missing' },
      { type: 'modifyStat', target: 'hp', delta: -15 },
      { type: 'modifyStat', target: 'corruption', delta: 12 },
      { type: 'modifyStat', target: 'hunger', delta: -15 },
      { type: 'modifyStat', target: 'thirst', delta: -18 },
      { type: 'unlockHudModules', modules: ['vitals', 'environment'] },
      { type: 'gotoNode', nodeId: 'awaken_corridor' },
    ]);
    // 决裂路线昏迷选项不触发诺亚失联
    const estrangedChoice = disaster.choices[1];
    expect(estrangedChoice.effects.some((e) => e.type === 'setNpcStatus')).toBe(false);
  });

  it('awaken_corridor 环境数据完整，所有序章文案均可读取且无缺失回退', () => {
    const awaken = reg.nodes.get('awaken_corridor');
    expect(awaken.phase).toBe('world');
    expect(awaken.onEnterEffects).toContainEqual({ type: 'setTime', minutes: prologueTimeMinutes(2, 14, 20) });
    expect(awaken.world).toBeDefined();
    expect(reg.t(awaken.world!.locationKey)).toBe('奥兰大学 · 坍塌的走廊');
    expect(awaken.world!.env.map((e) => [reg.t(e.keyKey!), reg.t(e.valueKey!)])).toEqual([['灰雾', '高']]);
    expect(awaken.world!.intel.map((i) => [reg.t(i.cardLabelKey!), reg.t(i.cardValueKey!)])).toEqual([
      ['安全', '低'],
      ['物资', '中'],
    ]);
    expect(awaken.world!.objectives.map((k) => reg.t(k))).toEqual(['在灰雾中活下去']);
    expect(awaken.world!.exits.map((e) => [reg.t(e.labelKey), reg.t(e.statusKey!)])).toEqual([
      ['中央广场', '灰雾浓重'],
      ['学生宿舍区', '可通行'],
      ['学院南门', '封锁'],
    ]);

    const prologueIds = [
      'prologue_departure',
      'prologue_station',
      'prologue_train',
      'prologue_dorm_meet',
      'prologue_dorm_chat',
      'prologue_day2_morning',
      'prologue_plaza_incident',
      'prologue_plaza_candy',
      'prologue_day2_disaster',
      'awaken_corridor',
    ];
    for (const id of prologueIds) {
      const node = reg.nodes.get(id);
      for (const key of [node.titleKey, ...node.textKeys]) {
        expect(reg.t(key), key).not.toContain('[missing:');
        expect(dict[key]?.length ?? 0, key).toBeGreaterThan(0);
      }
    }
  });
});

describe('到站、报到与宿舍的衔接', () => {
  it('按站点推进地图，过渡正文带 AI 标记，途中存读档不跳场景或重复结算', () => {
    const engine = new GameEngine(reg, new SaveManager(new MemoryStorageAdapter(), reg));
    engine.setAutoSave(false);
    engine.start();
    try {
      engine.dispatch({ type: 'NEW_GAME', seed: 37 });
      for (const choiceId of ['departure_go', 'station_board']) {
        expect(engine.dispatch({ type: 'CHOOSE', choiceId })).toBe(true);
      }
      expect(canShowPersistentWorldMap(engine.store.getState(), engine.currentNode())).toBe(false);

      const stages = [
        { choiceId: 'train_arrive', nodeId: 'prologue_oran_arrival', mapId: 'oran_station', target: 'south_gate', nextChoice: 'arrival_go_university', time: prologueTimeMinutes(1, 13, 20) },
        { choiceId: 'arrival_go_university', nodeId: 'prologue_enrollment', mapId: 'south_gate', target: 'dorm_hub', nextChoice: 'enrollment_go_dorm', time: prologueTimeMinutes(1, 14, 10) },
      ];
      for (const stage of stages) {
        expect(engine.dispatch({ type: 'CHOOSE', choiceId: stage.choiceId })).toBe(true);
        const state = structuredClone(engine.store.getState());
        expect(state.locationId).toBe(stage.nodeId);
        expect(state.time).toBe(stage.time);
        expect(state.questItems?.oran_ticket ?? 0).toBe(0);
        expect(state.wallet?.balance).toBe(1980);
        expect(state.npcs.noah.met).toBe(false);
        expect(state.unlockedHud.survival).toBe(false);
        expect(state.inventory.warm_bread ?? 0).toBe(0);
        expect(isFreeWorldMap(state)).toBe(false);
        expect(canShowPersistentWorldMap(state, engine.currentNode())).toBe(true);
        expect(engine.currentNode().textKeys.every(isGeneratedStory)).toBe(true);
        const graph = buildWorldMapGraph(engine);
        expect(graph.effect).toBe('none');
        expect(graph.nodes.find(n => n.isCurrent)?.id).toBe(stage.mapId);
        const destination = graph.nodes.find(n => n.id === stage.target)!;
        expect(destination.action).toBe('choice');
        expect(destination.choice?.id).toBe(stage.nextChoice);
        expect(destination.pathIds[0]).toBe(stage.mapId);
        expect(destination.pathIds.at(-1)).toBe(stage.target);
        expect(destination.pathIds.length).toBeGreaterThanOrEqual(3);
        for (let i = 1; i < destination.pathIds.length; i++) {
          const a = destination.pathIds[i - 1], b = destination.pathIds[i];
          expect(graph.edges.some(e => e.from === a && e.to === b || e.from === b && e.to === a)).toBe(true);
        }

        engine.saves.save('manual_1', state);
        expect(engine.dispatch({ type: 'CHOOSE', choiceId: stage.nextChoice })).toBe(true);
        engine.dispatch({ type: 'LOAD_SLOT', slotId: 'manual_1' });
        const restored = engine.store.getState();
        expect(restored.locationId).toBe(stage.nodeId);
        expect(restored.time).toBe(stage.time);
        expect(restored.wallet).toEqual(state.wallet);
        expect(restored.inventory).toEqual(state.inventory);
        expect(restored.questItems).toEqual(state.questItems);
        expect(restored.npcs.noah.met).toBe(false);
        expect(buildWorldMapGraph(engine).nodes.find(n => n.isCurrent)?.id).toBe(stage.mapId);
        expect(restored.log.filter(e => e.style === 'narrative').map(e => e.key))
          .toEqual(state.log.filter(e => e.style === 'narrative').map(e => e.key));
      }

      expect(engine.dispatch({ type: 'CHOOSE', choiceId: 'enrollment_go_dorm' })).toBe(true);
      const dorm = engine.store.getState();
      expect(dorm.locationId).toBe('prologue_dorm_meet');
      expect(dorm.time).toBe(prologueTimeMinutes(1, 18, 40));
      expect(dorm.npcs.noah.met).toBe(true);
      expect(dorm.inventory.warm_bread).toBe(1);
      expect(dorm.wallet?.balance).toBe(1980);
      expect(buildWorldMapGraph(engine).nodes.find(n => n.isCurrent)?.id).toBe('dorm_hub');
      expect(engine.currentNode().textKeys.some(isGeneratedStory)).toBe(false);
      expect(engine.dispatch({ type: 'SUBMIT_NAME', name: '阿岚' })).toBe(true);
      expect(engine.store.getState().locationId).toBe('prologue_dorm_chat');
    } finally {
      engine.stop();
    }
  });
});

describe('序章语义标记铁律', () => {
  it('prologue 正文包裹标记后去掉标记与原文 100% 一致，且所有带 id 标记均已在词条注册表注册', () => {
    const expectedRaw = [
      '「知道了，你就放心吧，我已经能照顾好自己了。」',
      '出门后，我坐上马车前往魔力列车站。这里是白杨镇，一个再普通不过的小镇。',
    ];
    expect(richTextToPlain(rawDict['prologue.node.prologue_departure.p3'])).toContain(expectedRaw[1]);

    for (const [key, raw] of Object.entries(rawDict)) {
      if (!key.startsWith('prologue.') || !raw.includes('[[')) continue;
      expect(raw).not.toMatch(/\[\[[^\]]*\|[^\]]*\|/);
      const m = [...raw.matchAll(/\[\[([^\]|]+)\|([^\]]+)\]\]/g)];
      expect(m.length).toBeGreaterThan(0);
      for (const match of m) {
        const spec = match[2];
        if (spec.includes(':')) {
          expect(reg.glossary.has(spec), `${key} 引用未注册词条 ${spec}`).toBe(true);
        } else {
          expect(['loc', 'npc', 'goal', 'term', 'item']).toContain(spec);
        }
      }
    }
  });
});

describe('序章六阶段模块解锁编排（引擎层逐字阶段数据）', () => {
  it('严格按阶段顺序解锁 objective -> inventory/time -> npc/survival -> map -> vitals/environment', async () => {
    const { GameEngine, SaveManager, MemoryStorageAdapter, prologueTimeMinutes: ptm } = await import('../src/core');
    const { createContentRegistry } = await import('../src/content');
    const reg2 = createContentRegistry('zh-CN');
    const engine = new GameEngine(reg2, new SaveManager(new MemoryStorageAdapter(), reg2));
    engine.setAutoSave(false);
    engine.start();

    engine.dispatch({ type: 'NEW_GAME', seed: 1 });
    const u1 = engine.store.getState().unlockedHud;
    expect(Object.values(u1).every((v) => v === false)).toBe(true);
    expect(engine.store.getState().inventory).toEqual({});

    engine.dispatch({ type: 'CHOOSE', choiceId: 'departure_go' });
    const st = engine.store.getState();
    expect(st.unlockedHud.objective).toBe(true);
    expect(st.unlockedHud.time).toBe(false);
    expect(st.unlockedHud.inventory).toBe(false);
    expect(st.objectiveKey && reg2.t(st.objectiveKey)).toBe('购买前往奥兰市的车票');

    engine.dispatch({ type: 'CHOOSE', choiceId: 'station_board' });
    const tr = engine.store.getState();
    expect(tr.unlockedHud.inventory).toBe(true);
    expect(tr.unlockedHud.time).toBe(true);
    expect(tr.questItems?.oran_ticket).toBe(1);
    expect(tr.time).toBe(ptm(1, 9, 30));
    expect(reg2.t(tr.objectiveKey!)).toBe('搭乘列车前往奥兰市');

    engine.dispatch({ type: 'CHOOSE', choiceId: 'train_arrive' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'arrival_go_university' });
    engine.dispatch({ type: 'CHOOSE', choiceId: 'enrollment_go_dorm' });
    const dm = engine.store.getState();
    expect(dm.unlockedHud.npc).toBe(true);
    expect(dm.unlockedHud.survival).toBe(true);
    expect(dm.unlockedHud.map).toBe(false);
    expect(dm.unlockedHud.vitals).toBe(false);
    expect(dm.questItems?.oran_ticket ?? 0).toBe(0);
    expect(dm.inventory.warm_bread).toBe(1);
    expect(dm.time).toBe(ptm(1, 18, 40));
    expect(dm.stats).toMatchObject({ hunger: 65, thirst: 60, nutrition: 85 });
    expect(reg2.t(dm.objectiveKey!)).toBe('在宿舍安顿下来');
  });
});
