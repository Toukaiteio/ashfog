# 当前剧情情绪评分与节奏评估

这是一份基于当前项目正文的编辑评估，不是玩家测试结果。分数表示该段给玩家留下的主导情绪方向，不表示文笔质量、玩法难度或情绪强度。不同玩家对同一场景的感受可能不同，整数只用于对照节奏，不应当作精密测量。

## 阅读口径

- 范围：序章与当前主线任务，拆为49个情绪段；另评28项角色支线或条件分支、16个地区偶遇和16个节日。当前已经接入、尚待作者审阅的AI续写也计入。
- 主曲线参考：救回并照顾诺亚，达到好感条件并接受分别前的亲吻，再完成返乡、白杨镇修复、三地联络与回校。诺亚照护与部分家庭日常是这条参考路线选入的可选内容，不是主线硬门槛。
- 顺序：按叙事推进安排；校园观测、配药和各处修复可以交叉进行。横轴的每一段等距，不代表相同字数或相同游玩时间。22处校园设施合并为一个修复段，因此实际游玩时这一段可能比曲线上显得更长。
- 分支：接受、婉拒和普通告别互斥。多重承诺败露也不是主线必经。支线、偶遇与节日没有统一触发顺序，不串成假定所有人都会经历的主线。
- 边界：通用战斗、搜刮和重复制作只在影响所在段落时考虑，不逐次打分。旧版本撤离遇袭卡保留在兼容代码中，当前新游戏不再由跨日自动推进，因此不把它算作现行主线中段的强制第二次灾难。

## 评分尺度

| 分数 | 情绪锚点 |
| --- | --- |
| −5 | 灾难、近乎绝望或严重信任破裂 |
| −4 | 强烈恐惧、失落或关系受伤 |
| −3 | 明显悲伤、孤独或持续危险 |
| −2 | 忧虑、难过、失去把握 |
| −1 | 轻度不安、疲惫或惆怅 |
| 0 | 中性、审慎、信息或取舍主导 |
| +1 | 稍有希望、轻松或进展 |
| +2 | 明确安心、互助或成就 |
| +3 | 温暖、信任或阶段性释然 |
| +4 | 强烈亲密、振奋或重要修复 |
| +5 | 多段担忧集中释放的极强幸福与团聚 |

例如救援有很强的情绪强度，但只要人仍昏迷、危险尚未解除，就可能是负分；平静上课的强度不高，却可以是温暖的正分。追思日的负分也不意味着这段不好。

## 整体判断

当前故事的主导基调是：在灾难中靠相互照顾，一点点把可生活的地方找回来。早期靠失散与救援制造落差，中期靠分别、团聚和家乡修复兑现感情，后期偏重可靠的协作与责任交接，最后回到终于能安心上课的身份感。

1. **开篇落差最强。** 从面包、奶糖和被接纳，跌到塔爆与失散，是当前最清楚的一次安全感崩塌。诺亚苏醒把这次下坠接住，构成早期完整的情感往返。
2. **家门口的团聚最有积累。** 担心父母从校园恢复后开始，经过返乡登记、慢速徒步与分别才兑现；旧碗、袖口和没擦完的杯子让情感落在具体关系里。
3. **诺亚的分别是玩家可改变的明显转折。** 接受时先到+4再回到−2，婉拒时两段都为−3，普通告别是+2到−1。不能把其中一条当成所有玩家的固定体验。
4. **后半段的温暖成立，但重复较多。** 校园修复、白杨镇修复与青河站修灯都经历发现故障、设备用灯、隔离、验收的过程。实作对象改变了，主导感受仍常是审慎操作与小幅放心。玩家若对维修玩法不敏感，可能比文字曲线更早感到单调。
5. **悬疑扩大，情绪代价却还没明显扩大。** 塔内记录推翻灾难起点、试走时灯夹松动，当前都被专业处置很快接住。它们能带来好奇，尚未产生与具体人物的新矛盾、失去或艰难修复相当的情感下探。
6. **结尾适合作为阶段收束。** 值班员主动接过信件、霍尔留意停灯记录、主角终于翻开课本，兑现的是有人分担后的松气。黑雾起源仍未解开，所以它不是全剧终局的胜利。

## 若之后调整剧情，优先看哪里

- 先保留已经奏效的诺亚照护、父母团聚与课堂收束。当前缺的不是再多一场同样的维修成功。
- 三地联络后可考虑一段与已认识人物直接有关的分歧：例如对停走条件、该由谁承担风险、或某封不能轻易代人作答的信产生不同意见。让人物有各自坚持，比再加一次突然坏灯更能改变情感节奏。这里仅是后续方向，本次没有添加剧情。
- 灯闪溯源可以继续保留严谨调查，但下一步线索最好改变某段关系或某个人的决定；不能仅靠文件告诉玩家谜团更大。
- 先送灯或先送药与家信，目前是0分的责任取舍，玩法收益清楚。若希望玩家更记得选择，可补一名具体收件人或接班人的后续反应；无需用无预警死亡惩罚玩家。
- 地区偶遇大多是+1至+3的轻度互助，能提供呼吸空间，无法保证每个玩家都会遇到，也难以承担主线转折。节日中的追思日保留必要的哀思，其他节日多是温暖变体。
- 不追求机械地每章一高一低，也不为曲线好看而强加惨剧。要判断的是：新的情绪有没有新的对象、新的关系变化和足够的积累。

## 主线参考路线：49段

| 段落 | 章节 | 情节 | 评分 | 主导情绪与依据 | 正文定位 |
| --- | --- | --- | --- | --- | --- |
| 1 | 序章 | 离家去上大学 | +2 | **期待，夹着不舍**。考上大学与父母的叮嘱提供温暖起点；独自远行有紧张，但尚无切身威胁。 | [prologue.ts · prologue_departure](../src/content/locales/zh-CN/events/prologue.ts#L10) |
| 2 | 序章 | 买票与初次乘车 | +1 | **新鲜，有点拘谨**。售票时声音发抖、车厢里的暖光与木头味，让第一次远行显得可亲而略生疏。 | [prologue.ts · prologue_station](../src/content/locales/zh-CN/events/prologue.ts#L17) |
| 3 | 序章 | 列车上的两次灯闪 | 0 | **短暂疑虑**。异常打断平静，却很快恢复；乘客和主人公都没有追究，伏笔尚未变成恐惧。 | [prologue.ts · prologue_train](../src/content/locales/zh-CN/events/prologue.ts#L29) |
| 4 | 序章 | 诺亚接过行李，递来面包 | +4 | **被接纳，温暖亲近**。陌生城市里第一次有人主动照顾自己，热水、面包和室友承诺迅速建立归属感。 | [prologue.ts · prologue_dorm_meet](../src/content/locales/zh-CN/events/prologue.ts#L38) |
| 5 | 序章 | 聊家乡，发现两人都遇过灯闪 | +2 | **熟悉中掺入一点疑惑**。交换家乡经历让关系升温；共同的灯闪经历只带来轻微的不对劲。 | [prologue.ts · prologue_dorm_chat](../src/content/locales/zh-CN/events/prologue.ts#L50) |
| 6 | 序章 | 广场绊倒、拥抱与奶糖 | +4 | **轻喜剧与暧昧**。肢体接触、旁人的误会和诺亚的照料把日常亲密推到灾难前的高点。 | [prologue.ts · prologue_plaza_incident](../src/content/locales/zh-CN/events/prologue.ts#L79) |
| 7 | 序章 | 听校长迟迟讲不完的三点 | +1 | **无奈，好笑**。脚酸、犯困与冗长讲话属于熟悉的校园烦恼，也让接下来的断裂更突然。 | [prologue.ts · prologue_day2_disaster](../src/content/locales/zh-CN/events/prologue.ts#L123) |
| 8 | 序章 | 塔爆、灰雾与诺亚失散 | −5 | **惊恐，失去依靠**。碎石、人群和雾墙同时袭来，诺亚推开主角却倒下，关系与环境的安全感一起被摧毁。 | [prologue.ts · a2](../src/content/locales/zh-CN/events/prologue.ts#L133) |
| 9 | 序章 | 独自在半塌走廊醒来 | −4 | **孤独，担心，求生**。身体疼痛、应急灯将熄和只剩布包的破口，把灾难转化为无人可以依靠的处境。 | [prologue.ts · awaken_corridor](../src/content/locales/zh-CN/events/prologue.ts#L143) |
| 10 | 校园修复 | 冲进灰雾，抱回诺亚 | −3 | **恐惧中抓住希望**。找到人带来强烈松气，但僵硬、浅呼吸和再次昏迷使整段仍以救援危机为主。 条件：参考路线选择救人；主线并不强制。 | [dorm.ts · awaken_rescue_noah](../src/content/locales/zh-CN/events/dorm.ts#L11) |
| 11 | 校园修复 | 守着昏迷的诺亚，设法求药 | −1 | **担忧里有依恋**。宿舍庇护和握住手腕带来温暖，可人还没真正脱险；亲密没有完全冲淡病情。 条件：照护与求药可通过不同途径完成，不限定先后。 | [dorm.ts · care_1](../src/content/locales/zh-CN/events/dorm.ts#L106) |
| 12 | 校园修复 | 诺亚醒来，说知道你会来救他 | +4 | **释然，信任，心动**。从害怕失去转成能相互回应，暖手、热食和拌嘴让救援真正获得情感回报。 条件：诺亚被救回并康复；不把苏醒当作所有玩家必经的门槛。 | [dorm.ts · wake_13](../src/content/locales/zh-CN/events/dorm.ts#L128) |
| 13 | 校园修复 | 值班记录或艾琳证词指出异常 | −2 | **疑惧，安全感动摇**。黑雾可能早于塔爆出现，原先以为清楚的灾难顺序开始不可靠。 条件：可由值班簿调查；救援艾琳后有更具人物情感的证词版本。 | [ai_campus.ts · register_note](../src/content/locales/zh-CN/events/ai_campus.ts#L11) |
| 14 | 校园修复 | 和霍尔做两盏灯的小试验 | 0 | **审慎，好奇**。老师承认还不了解黑雾，用可观察的现象代替猜测；悬疑转入理性探索。 | [ai_campus.ts · test_pair](../src/content/locales/zh-CN/events/ai_campus.ts#L15) |
| 15 | 校园修复 | 教学楼后追查黑雾接头 | −1 | **小心翼翼，有所发现**。黑雾沿地下线路活动令人不安，但隔开铜柄后它退去，危险开始有了应对办法。 | [ai_campus.ts · lamp_wire](../src/content/locales/zh-CN/events/ai_campus.ts#L22) |
| 16 | 校园修复 | 导流试验成功，配出的药帮到同学 | +2 | **有用，能动手改变事情**。课堂接法和校医室药液都得到直接反馈，主人公从被救助者转为能帮忙的人。 条件：课堂与配药可并行；此处合成一个情绪段。 | [ai_campus.ts · brew_patient](../src/content/locales/zh-CN/events/ai_campus.ts#L31) |
| 17 | 校园修复 | 天台与看台观测，认出两次灯闪 | −1 | **恍然，同时担心**。列车伏笔和眼前的顺序对上，发现宿舍也可能被错误断线牵连，解答带来新压力。 | [ai_campus.ts · stand_compare](../src/content/locales/zh-CN/events/ai_campus.ts#L37) |
| 18 | 校园修复 | 修好校园各处备用设施 | +1 | **踏实，逐步改善**。水、热食、灯和通道逐一恢复，多是小幅成就；22处设施的反复操作可能稀释兴奋感。 条件：22处修复按一个日常修复段评分，不等同于只有一次操作。 | [campus.ts · CAMPUS_WORKS](../src/core/systems/campus.ts#L14) |
| 19 | 校园修复 | 广场隔线，等各处白布回讯 | 0 | **屏息确认，渐渐放心**。断线仍有风险，最后确认宿舍灯没灭才松气；成功与悬着的担忧大体相抵。 | [ai_campus.ts · plaza_switch](../src/content/locales/zh-CN/events/ai_campus.ts#L41) |
| 20 | 校园修复 | 重启魔力塔，校园逐路亮起 | +4 | **振奋，群体协作的回报**。每推一根铜柄就收到一处白布回讯，雾散后能重新看清校园，成果可见且与开篇呼应。 | [ai_campus.ts · restore_yard](../src/content/locales/zh-CN/events/ai_campus.ts#L47) |
| 21 | 校园修复 | 望见校外黑雾，开始担心父母 | −2 | **喜悦回落，牵挂家里**。校内修好了，校外仍看不清；胜利立即转化为没有家人消息的焦虑。 | [ai_campus.ts · restore_city](../src/content/locales/zh-CN/events/ai_campus.ts#L52) |
| 22 | 返乡 | 登记返乡，把父母名字也写上 | −1 | **焦急里有了方向**。有人从白杨镇走出来是好消息，但没有自家消息；写下名字比空等更有希望。 | [ai_homecoming.ts · plan_5](../src/content/locales/zh-CN/events/ai_homecoming.ts#L73) |
| 23 | 返乡 | 跟队徒步，穿过仍有黑雾的路 | −2 | **疲惫，克制着着急**。步行、老人掉队和停灯检查让归家变得漫长；同伴照应能缓冲，却不能消除担心。 | [ai_homecoming.ts · road_2](../src/content/locales/zh-CN/events/ai_homecoming.ts#L92) |
| 24 | 返乡 | 诺亚亲吻，玩家抱住他 | +4 | **心动，明确彼此的承诺**。分别前终于说出喜欢，拥抱回应积累的照顾与信任；家人未明和即将分开使幸福带着牵挂。 条件：诺亚在场且好感≥60；图中可切换婉拒或普通告别。 | [romance.ts · accept_1](../src/content/locales/zh-CN/events/romance.ts#L18) |
| 25 | 返乡 | 两支队伍分开，灯绕过草坡 | −2 | **不舍，带着约定继续走**。不管是否确立关系，熟悉的同伴真的离开视野，前路与家人的问题仍要独自面对。 | [romance.ts · part_after_kiss](../src/content/locales/zh-CN/events/romance.ts#L21) |
| 26 | 返乡 | 回到镇西，站在家门口不敢敲 | −1 | **近乡情怯**。熟悉的靴子、灯和院门提供希望，可真正见到人之前，担心尚未落地。 | [ai_homecoming.ts · poplar_home](../src/content/locales/zh-CN/events/ai_homecoming.ts#L20) |
| 27 | 返乡 | 父母开门，重新喝到家里的汤 | +5 | **团聚，积压的害怕终于释放**。妈妈抱住主角、爸爸接过包和缺口朝后的旧碗，把跨越多段的牵挂集中兑现。 | [ai_homecoming.ts · family_1](../src/content/locales/zh-CN/events/ai_homecoming.ts#L107) |
| 28 | 白杨镇修复 | 图书馆里的床位与避难登记 | −2 | **心疼，意识到他人仍无家可回**。自家平安和书架间的临时床位形成落差，修复目标从报自家平安扩展到邻里生活。 | [ai_homecoming.ts · selma_1](../src/content/locales/zh-CN/events/ai_homecoming.ts#L129) |
| 29 | 白杨镇修复 | 检查老井，找到向镇内蔓延的黑雾 | −1 | **警觉，但不再无措**。异常仍在移动，不过校园经验让主角能先查清开关、线路和受影响的水泵。 | [ai_homecoming.ts · trace_2](../src/content/locales/zh-CN/events/ai_homecoming.ts#L132) |
| 30 | 白杨镇修复 | 给图书馆和集市接备用灯 | +2 | **安心，具体地照顾人**。亲眼看见人在灯下吃饭，接班人员能自己换灯；成就落到日常处境，而非抽象数值。 | [ai_homecoming.ts · shelter_4](../src/content/locales/zh-CN/events/ai_homecoming.ts#L140) |
| 31 | 白杨镇修复 | 断开镇外故障线，确认灯没有熄 | 0 | **紧张地操作，成功后放松**。扳手、汗和黑雾的回缩带来短促压力，但众人准备充分，没有发展成新的失控。 | [ai_homecoming.ts · isolate_3](../src/content/locales/zh-CN/events/ai_homecoming.ts#L144) |
| 32 | 白杨镇修复 | 街道重新供魔，阳光照到屋顶 | +4 | **振奋，终于能回家生活**。恢复水泵、镇西住宅和图书馆搬出的铺盖，让修复转化成众人的归家与重获日常。 | [ai_homecoming.ts · restore_5](../src/content/locales/zh-CN/events/ai_homecoming.ts#L151) |
| 33 | 白杨镇修复 | 镇外依旧有雾，求助名单越写越长 | 0 | **清醒，责任仍在**。胜利没有消除更大问题，但具体的后续名单让未知不再等同于完全无望。 | [ai_homecoming.ts · restore_6](../src/content/locales/zh-CN/events/ai_homecoming.ts#L152) |
| 34 | 白杨镇修复 | 向父母报平安，商量下一次出门 | +3 | **被支持，也学会交代去向**。备用灯留在手边、爸爸认可合作、妈妈要求多带水，亲情成为继续行动的支撑。 条件：修复后的可选家庭收束，纳入参考路线；也可先推进车站主线。 | [ai_homecoming.ts · tell_family_1](../src/content/locales/zh-CN/events/ai_homecoming.ts#L156) |
| 35 | 三地联络 | 车站未回的求助，母亲托问女儿吃饭没有 | −2 | **牵挂，体会别人的等待**。没人回话的纸条和不愿让女儿知道自己哭过的阿姨，把新的任务落回亲人的不安。 | [ai_main.ts · roster_2](../src/content/locales/zh-CN/events/ai_main.ts#L40) |
| 36 | 三地联络 | 在青河核对人名，看见缺了一截的桥 | −1 | **有回音，却不能放心**。找到部分人是小小希望，但仍有人待查，坏桥也明确说明亮灯不等于道路已经恢复。 | [ai_main.ts · qinghe_3](../src/content/locales/zh-CN/events/ai_main.ts#L47) |
| 37 | 三地联络 | 青河站两盏独立灯亮起 | +2 | **踏实，有一个能停下来的地方**。药包能离开湿地，带孩子的人能看见台阶，局部庇护让抽象联络变得具体。 | [ai_main.ts · lamps_4](../src/content/locales/zh-CN/events/ai_main.ts#L53) |
| 38 | 三地联络 | 奥兰站终于取下几张寻人纸 | +3 | **松气，消息真的送到了**。工人认出同事名字并叫人再念一次，前面送信抄名的劳动有了可辨认的人物回报。 | [ai_main.ts · deliver_2](../src/content/locales/zh-CN/events/ai_main.ts#L55) |
| 39 | 三地联络 | 两镇记录都写着塔爆前主线就已抖动 | −1 | **疑惑重新浮现**。刚得到回音就发现灾难起点仍有疑问；只有书面异常，还没有眼前受威胁的人。 | [ai_main.ts · deliver_3](../src/content/locales/zh-CN/events/ai_main.ts#L56) |
| 40 | 灯闪溯源 | 核对塔内记录，最响的一声不是开头 | −2 | **既有解释被推翻的不安**。故障可能从外面传入，说明修好学校和家乡仍未触及起源；悬疑变大，但没有即时危机。 | [ai_main.ts · tower_3](../src/content/locales/zh-CN/events/ai_main.ts#L60) |
| 41 | 灯闪溯源 | 三盏教具验证独立供魔能隔开故障 | +1 | **小幅安心，问题有了边界**。实验得到可复现的结果，同时明确不能解释黑雾来源；是有限进展，不是揭开真相。 | [ai_main.ts · model_3](../src/content/locales/zh-CN/events/ai_main.ts#L65) |
| 42 | 灯闪溯源 | 首批物资先备灯，还是先送药与家信 | 0 | **责任与取舍**。两种方案都保留急药运输，后果明示且可继续通关，主要感受是权衡而非悲剧。 条件：先灯偏长期稳妥；先药与信偏当下关怀，本段总体均评0。 | [ai_main.ts · plan_4](../src/content/locales/zh-CN/events/ai_main.ts#L70) |
| 43 | 灯闪溯源 | 首次试走，绕坏桥并因灯夹松动停下 | −1 | **谨慎，短暂提心**。坏桥与松动灯夹提醒危险尚在，但工人及时停队处置，没有造成实际损失。 | [ai_main.ts · trial_3](../src/content/locales/zh-CN/events/ai_main.ts#L80) |
| 44 | 灯闪溯源 | 平安抵达，领队提醒不能总靠一个人 | +2 | **踏实，开始学会交出去**。顺利抵达证明方案可行，领队的话把下一阶段目标从继续奔忙转为有人接班。 | [ai_main.ts · trial_4](../src/content/locales/zh-CN/events/ai_main.ts#L81) |
| 45 | 交接与归校 | 白杨镇接班人照说明自己换好灯 | +2 | **被分担，愿意放手**。主角改写含糊的说明，镇民能独立排查，完成了从自己会做到别人也会的转变。 | [ai_main.ts · poplar_handover_3](../src/content/locales/zh-CN/events/ai_main.ts#L84) |
| 46 | 交接与归校 | 青河镇完成交接与撤回演练 | +2 | **可靠，有限范围内的安心**。黑雾和坏桥还在，值班人员却知道何时停走、退回哪里；可靠来自准备而非雾全散。 | [ai_main.ts · qinghe_handover_3](../src/content/locales/zh-CN/events/ai_main.ts#L88) |
| 47 | 交接与归校 | 护送表上墙，值班员接过新的托信 | +3 | **释然，事情能自行运转**。主角下意识伸手，却已有接班人递出登记纸，这个小动作兑现了前面反复教接班的努力。 | [ai_main.ts · open_3](../src/content/locales/zh-CN/events/ai_main.ts#L94) |
| 48 | 交接与归校 | 交实作报告，老师保留停灯那一页 | +3 | **被认真看见，获得认可**。霍尔肯定如实记录与知道边界，认可的是具体判断和成长，而不只是最后亮着的灯。 | [ai_main.ts · epilogue_2](../src/content/locales/zh-CN/events/ai_main.ts#L96) |
| 49 | 交接与归校 | 放下沿路记录，终于坐下来听课 | +4 | **归属，平静的希望**。家里能收消息、两镇有人接班，主角不必一被叫名就担心灯坏；入学初衷获得阶段回应。 | [ai_main.ts · epilogue_5](../src/content/locales/zh-CN/events/ai_main.ts#L100) |

## 岔路口回应的替代评分

| 回应 | 第24段 | 第25段 | 情绪后果 |
| --- | --- | --- | --- |
| 接受亲吻 | +4 | −2 | 相互照顾终于被说成喜欢，拥抱得到回应；即将分离使幸福仍有牵挂。关系确立后必须立刻分头回家，亲密高点转为看着灯光远去的不舍。 |
| 轻推开诺亚 | −3 | −3 | 诺亚低头攥紧包带，玩家陪他缓过来；初吻的坦白让这次拒绝比普通告别更沉重。拒绝之后队伍就要出发，没有当场修复情绪的空间；好感设为45不代表主线被阻断。 |
| 未达亲吻条件，普通告别 | +2 | −1 | 地址、领口和出门叮嘱承接室友情谊，有被惦念的温暖，但没有确认恋爱的强烈峰值。目送熟悉的人转过草坡，以会再联系的约定缓冲失落。 |

无诺亚路线不沿用本参考曲线中救援、苏醒、亲吻的分数。若需要对比整条无诺亚路线，应另外剔除这些段落重排，而不是把缺失情节当成0分。

## 角色支线与条件分支：28项

| 情节 | 分组 | 评分 | 主导情绪与依据 | 正文定位 |
| --- | --- | --- | --- | --- |
| 奶糖越界后诺亚冷脸离场 | 关系与救援分支 | −4 | **尴尬，强烈关系断裂**。上一刻的体贴突然变成疏远与失望，负面冲击来自信任骤断。 | [prologue.ts · log_mouth_4](../src/content/locales/zh-CN/events/prologue.ts#L121) |
| 先撤回宿舍，面对诺亚空着的床 | 关系与救援分支 | −3 | **孤独，悬而未决**。手册和半杯水仍在，人却不知下落；安全没有带来真正放心。 | [dorm.ts · dorm_arrival_missing](../src/content/locales/zh-CN/events/dorm.ts#L57) |
| 准备后再次进广场救回诺亚 | 关系与救援分支 | −2 | **紧张转为松气**。终于找到呼吸着的人，但一路反复低头查看、攥着袖口，后怕仍占很大份量。 | [ai_campus.ts · search_back](../src/content/locales/zh-CN/events/ai_campus.ts#L68) |
| 放弃搜救，拉上宿舍窗帘 | 关系与救援分支 | −3 | **退缩，自保后的沉默**。正文明确切断对外的关心，房间的空与前面被照顾的经历形成落差；不替每位玩家断言内疚。 | [dorm.ts · log_abandon_1](../src/content/locales/zh-CN/events/dorm.ts#L68) |
| 求药，答应帮莉娜找室友 | 莉娜与艾琳 | +1 | **交换援手，小小希望**。两人都在担心室友，承诺搜救后得到信任与手链，但艾琳仍在雾里。 | [lina_ailin.ts · accept_6](../src/content/locales/zh-CN/events/lina_ailin.ts#L40) |
| 拒绝搜救，莉娜仍把药交给你 | 莉娜与艾琳 | −2 | **失望，不好意思**。莉娜的叹气与痛苦表情使免费拿到药也带着负担，没有轻松交易的满足。 | [lina_ailin.ts · refuse_2](../src/content/locales/zh-CN/events/lina_ailin.ts#L33) |
| 循泥脚印找到昏迷的艾琳 | 莉娜与艾琳 | −2 | **紧张，庆幸仍有呼吸**。陌生小路、冰凉身体与暗淡手链构成危险，好消息是还来得及把人带走。 | [lina_ailin.ts · s3_2](../src/content/locales/zh-CN/events/lina_ailin.ts#L107) |
| 临近约定时，莉娜自己把艾琳带回 | 莉娜与艾琳 | +1 | **松气，夹着迟到感**。没有找到人不等于艾琳失去救援，众人帮抬回宿舍缓解恐惧，主角的承诺仍留一点未完成感。 | [lina_ailin.ts · guarantee_4](../src/content/locales/zh-CN/events/lina_ailin.ts#L72) |
| 艾琳苏醒，莉娜抱住她 | 莉娜与艾琳 | +4 | **重逢，终于放心**。莉娜说还以为她再也回不来，直接说出之前压着的害怕，再用拥抱释放。 | [ailin_wake.ts · hug](../src/content/locales/zh-CN/events/ailin_wake.ts#L18) |
| 归还手链，莉娜另赠一条 | 莉娜与艾琳 | +3 | **害羞，互相珍惜**。物品从救援工具变成谢意和关心的载体，动作与脸红让关系升温。 | [lina_ailin.ts · return_6](../src/content/locales/zh-CN/events/lina_ailin.ts#L94) |
| 找回诺亚笔记，最后一页是食堂价目表 | 人物与探索 | +2 | **轻松，熟悉的小趣味**。失物找回有实在的好处，价目表以日常笑点缓冲灾后压力。 | [ai_campus.ts · notes_two](../src/content/locales/zh-CN/events/ai_campus.ts#L64) |
| 认识米拉，一起整理教具修灯 | 人物与探索 | +2 | **友好，合作中的熟悉**。学姐用一点打趣化解拘谨，明确有空时间和注意事项，提供可靠的同伴感。 | [ai_homecoming.ts · mira_2](../src/content/locales/zh-CN/events/ai_homecoming.ts#L82) |
| 罗文康复，先从贴药袋标签做起 | 人物与探索 | +2 | **关怀，逐渐恢复的日常**。康复者想出力，主角提醒不要搬重物；不必立刻恢复全部能力也能参与。 | [ai_homecoming.ts · rowan_2](../src/content/locales/zh-CN/events/ai_homecoming.ts#L87) |
| 炉房结霜，调查地下石室与粉笔记号 | 人物与探索 | 0 | **好奇，小心探索**。冷暖反差与地下通道略有悬疑，最后发现是运药近路，当前正文没有演成撤离灾难。 | [ai_campus.ts · chalk_reply](../src/content/locales/zh-CN/events/ai_campus.ts#L60) |
| 拼出隐藏塔内记录 | 人物与探索 | −1 | **好奇与疑虑**。拼图获得回报，同时留下标错纹路和可能被改动的疑问；尚未指向明确凶手。 | [ai_sites.ts · hidden_tower_record](../src/content/locales/zh-CN/events/ai_sites.ts#L76) |
| 在家陪父母叠衣服、吃饭和休息 | 返乡与感情 | +3 | **家常，安稳地被照顾**。妈妈检查擦伤、爸爸重复注意事项、热饭和熟悉房间，提供主线奔忙之间的落脚处。 | [ai_homecoming.ts · mother_3](../src/content/locales/zh-CN/events/ai_homecoming.ts#L117) |
| 照着地址，绕过坏桥去找诺亚 | 返乡与感情 | −1 | **惦记，重逢前的忐忑**。已有具体住址带来希望，黑雾、便道与反复摸地址又让担忧重新浮现。 | [ai_homecoming.ts · visit_3](../src/content/locales/zh-CN/events/ai_homecoming.ts#L166) |
| 诺亚开门，两人终于坐下报平安 | 返乡与感情 | +4 | **重逢，约定得到兑现**。核对彼此父母平安、握着胳膊不放和重新推近水杯，把分别后的牵挂落实到人。 | [ai_homecoming.ts · noah_7](../src/content/locales/zh-CN/events/ai_homecoming.ts#L174) |
| 邀请诺亚重新同行 | 返乡与感情 | +3 | **亲近，获得可靠陪伴**。先与家里商量，再检查熟悉的小布包，同行建立在安心安排之上。 | [ai_homecoming.ts · invite_3](../src/content/locales/zh-CN/events/ai_homecoming.ts#L177) |
| 让诺亚多陪家人，约好以后再来 | 返乡与感情 | +2 | **体谅，带一点不舍**。不同行没有被写成抛弃，地址与下次敲门的约定保留关系的稳定感。 | [ai_homecoming.ts · stay_2](../src/content/locales/zh-CN/events/ai_homecoming.ts#L179) |
| 诺亚支线正式作出伴侣承诺 | 返乡与感情 | +4 | **认真，亲密得到确认**。不是只帮忙或送礼，而是明确说想一起过日子，回答只对一个人说的期待。 | [romance.ts · noah](../src/content/locales/zh-CN/events/romance.ts#L14) |
| 替莉娜找齐落下的课堂讲义 | 返乡与感情 | +2 | **体贴，开始顾及自己的生活**。从只记着艾琳吃药变成能想到补课，帮助落在失去已久的学生日常。 | [romance.ts · notes_found](../src/content/locales/zh-CN/events/romance.ts#L29) |
| 莉娜说不只想一起补课 | 返乡与感情 | +4 | **心意相通，含蓄亲密**。等待对方把话说完、接住手、分一半讲义，明确关系又保留角色的日常表达。 | [romance.ts · lina](../src/content/locales/zh-CN/events/romance.ts#L25) |
| 与伴侣坐下休息，或公开承认关系 | 返乡与感情 | +3 | **安心，稳定的被选择感**。日常交流与关系确认提供持续支撑，强度低于第一次互相告白的峰值。 条件：没有隐瞒其他关系时的正常公开；多重承诺走另一个结果。 | [romance.ts · rest](../src/content/locales/zh-CN/events/romance.ts#L12) |
| 多重承诺败露，所有关系解除 | 返乡与感情 | −5 | **信任崩塌，严重失落**。好感清零且永久关闭涉事恋爱路线，损失直接落在长期情感投入；当前主要由系统结果文案承载。 条件：玩家主动造成的可选后果，不能当作正常主线的第二低谷。 | [romance.ts · scandal](../src/content/locales/zh-CN/events/romance.ts#L10) |
| 看到复课通知，再写一次班级姓名 | 校园学习 | +2 | **生活重新有秩序**。登记的内容从物资和去向变回课程，呼应刚入学的身份。 | [academy.ts · notice_1](../src/content/locales/zh-CN/events/academy.ts#L6) |
| 回路、施法控制与急救的日常训练 | 校园学习 | +1 | **专注，小幅进步**。三门课都从做错、重试到掌握，提供平稳的成长感，缺少明显人物冲突。 | [academy.ts · circuits](../src/content/locales/zh-CN/events/academy.ts#L10) |
| 实作考核通过，交齐三门记录 | 校园学习 | +3 | **成就，重新成为学生**。签字与登记确认努力，窗边的灯和同学补觉让灾后正常生活变得可信。 | [academy.ts · finished](../src/content/locales/zh-CN/events/academy.ts#L9) |

## 地区偶遇：16项

| 情节 | 分组 | 评分 | 主导情绪与依据 | 正文定位 |
| --- | --- | --- | --- | --- |
| 挂在门后的围巾 | 宿舍 | +1 | **顺手互助**。整理认领信息让一件悬着的小事有了着落，情绪回报轻微。 | [ai_encounters.ts · lost_scarf](../src/content/locales/zh-CN/events/ai_encounters.ts#L8) |
| 认出围巾的人 | 宿舍 | +2 | **小小团圆**。妈妈缝的小花把失物从普通物资变成感情寄托，找回有明确回报。 | [ai_encounters.ts · scarf_owner](../src/content/locales/zh-CN/events/ai_encounters.ts#L14) |
| 清早的一壶热水 | 宿舍 | +2 | **互相照应**。替别人提水后自己也分到一杯，关心形成一次很小的往返。 | [ai_encounters.ts · shared_kettle](../src/content/locales/zh-CN/events/ai_encounters.ts#L20) |
| 松开的灯罩 | 校园 | +1 | **协作后的轻松**。处理小故障并获得感谢，没有演成真实的险情。 | [ai_encounters.ts · loose_lamp](../src/content/locales/zh-CN/events/ai_encounters.ts#L26) |
| 散在楼梯边的讲义 | 校园 | +1 | **友好，重新谈课业**。捡纸和对箭头促成初识，日常接触多于强烈情绪。 | [ai_encounters.ts · fallen_notes](../src/content/locales/zh-CN/events/ai_encounters.ts#L33) |
| 自习室留着的座位 | 校园 | +2 | **归属，逐渐熟悉**。前一次认识的人记得留座，一起把教具点亮产生小群体的接纳感。 | [ai_encounters.ts · study_circle](../src/content/locales/zh-CN/events/ai_encounters.ts#L40) |
| 花坛边的育苗盘 | 校园 | +1 | **忙乱后松气**。帮忙护住幼苗是具体照料，天气压力短暂而可控。 | [ai_encounters.ts · herb_trays](../src/content/locales/zh-CN/events/ai_encounters.ts#L46) |
| 晚饭前的一小会儿 | 校园 | +3 | **陪伴，放慢脚步**。两人终于把赶路的急劲放下，交流无关危机的小事。 | [ai_encounters.ts · noah_evening](../src/content/locales/zh-CN/events/ai_encounters.ts#L52) |
| 卡在石缝里的车轮 | 奥兰沿路 | +1 | **互助，问题被解决**。抬车或垫木板解决眼前难题，换来食物和感谢。 | [ai_encounters.ts · cart_wheel](../src/content/locales/zh-CN/events/ai_encounters.ts#L58) |
| 没能寄出的家信 | 奥兰沿路 | 0 | **惦念，尚未得到回应**。托付带来连接人的机会，但收信人是否在镇里仍不确定。 | [ai_encounters.ts · unsent_letter](../src/content/locales/zh-CN/events/ai_encounters.ts#L65) |
| 受潮的登记簿 | 白杨镇 | +1 | **细小而实际的帮助**。把名字抄清使床位不混乱，是秩序的小幅修复。 | [ai_encounters.ts · damp_register](../src/content/locales/zh-CN/events/ai_encounters.ts#L72) |
| 水台边的一排桶 | 白杨镇 | +1 | **忙乱恢复秩序**。人群没有升级成争执，排顺队伍后获得轻微成就。 | [ai_encounters.ts · water_queue](../src/content/locales/zh-CN/events/ai_encounters.ts#L78) |
| 信封上的名字 | 白杨镇 | +3 | **惦念得到回音**。收信人擦手、重读开头，让一趟顺路帮忙出现较强的情感回报。 | [ai_encounters.ts · letter_delivered](../src/content/locales/zh-CN/events/ai_encounters.ts#L84) |
| 重新摆到窗外的花盆 | 白杨镇 | +2 | **复苏，重新愿意好好生活**。街坊从紧闭窗户转向想看绿色，生活愿望开始超过单纯求生。 | [ai_encounters.ts · window_planters](../src/content/locales/zh-CN/events/ai_encounters.ts#L90) |
| 桥边待运的补给 | 青河镇 | +1 | **有人分担的踏实**。核对箱数、包好药品后没有大事故，仅减轻一次具体的忙乱。 | [ai_encounters.ts · bridge_supplies](../src/content/locales/zh-CN/events/ai_encounters.ts#L96) |
| 灯棚旁的河道 | 青河镇 | +1 | **温柔，夹着回不去的惆怅**。童年回忆与以后带你走的愿望偏暖，眼前被雾遮住的河道仍带一点失落。 | [ai_encounters.ts · noah_river](../src/content/locales/zh-CN/events/ai_encounters.ts#L103) |

## 节日：16项

按开局9月起的一年顺序排列；公共活动、诺亚约会、莉娜约会分别评分。约会包含好友或伴侣共用的节日正文，伴侣结尾可能略增暖意，但不据此机械加分。地点节日景象作为当天气氛的一部分考虑，不把128条地点变体当作128个独立剧情转折。

| 日期 | 节日 | 公共活动 | 诺亚约会 | 莉娜约会 | 主导情绪与依据 | 正文定位 |
| --- | --- | --- | --- | --- | --- | --- |
| 09-07 | 迎新日 | +2 | +3 | +3 | **补回没过完的新生活**。重新介绍家乡与名字；约会用报到糗事、面包画和暂时不谈缺药补足人物温度。 | [festival.ts · welcome](../src/content/locales/zh-CN/events/festival.ts#L129) |
| 09-15 | 星灯夜 | +3 | +3 | +3 | **温柔的共同期待**。把星灯留在看得见的窗台，笨拙折纸与热饮使灾后的谨慎和亲近共存。 | [festival.ts · starlight](../src/content/locales/zh-CN/events/festival.ts#L137) |
| 10-01 | 丰穗节 | +3 | 无此活动 | 无此活动 | **共享，感激彼此**。每个人贡献一点食物，热粥和替值班者休息形成集体归属。 | [festival.ts · harvest](../src/content/locales/zh-CN/events/festival.ts#L145) |
| 10-16 | 归灯节 | +3 | +4 | +3 | **等你回来，有处可坐**。门边留灯与空凳回应归家主题；诺亚邀主角画第二张凳子，亲密表达尤其明确。 | [festival.ts · home_lights](../src/content/locales/zh-CN/events/festival.ts#L66) |
| 11-02 | 追思日 | −2 | 无此活动 | 无此活动 | **安静的哀思，有人陪着**。名字、说到一半的旧事和留灯承认失去，陪伴使它没有滑向绝望。 | [festival.ts · remembrance](../src/content/locales/zh-CN/events/festival.ts#L75) |
| 11-16 | 书页节 | +2 | +3 | +3 | **轻松，了解彼此的兴趣**。旧书和书签提供无关危机的话题；为对方选书表达细致的了解。 | [festival.ts · bookfair](../src/content/locales/zh-CN/events/festival.ts#L80) |
| 12-21 | 冬炉节 | +3 | +3 | +3 | **暖意，平常而稳定的照顾**。补衣、分汤和慢慢吃把安全落到身体感受，约会延续各人的照料习惯。 | [festival.ts · winter](../src/content/locales/zh-CN/events/festival.ts#L89) |
| 12-31 | 守岁夜 | +3 | +4 | +4 | **回望，愿意约定以后**。共同度过今年后说出明年还想被邀请、别总把自己排最后，情感指向共同的未来。 | [festival.ts · year_end](../src/content/locales/zh-CN/events/festival.ts#L150) |
| 01-01 | 晨钟节 | +2 | 无此活动 | 无此活动 | **平安，温和的新起点**。换历与互道平安是延续生活的小仪式，没有大型庆典的兴奋。 | [festival.ts · new_dawn](../src/content/locales/zh-CN/events/festival.ts#L6) |
| 02-04 | 融雪节 | +2 | 无此活动 | 无此活动 | **暖和，互相修补**。修手套和喝汤让冬季结束成为可触摸的小改善。 | [festival.ts · thaw](../src/content/locales/zh-CN/events/festival.ts#L11) |
| 03-12 | 新芽节 | +2 | +3 | +3 | **耐心，对未来有期待**。一起种苗、约好浇水把关系放进可以慢慢维护的日常。 | [festival.ts · spring](../src/content/locales/zh-CN/events/festival.ts#L16) |
| 04-20 | 花信日 | +2 | +4 | +3 | **含蓄表达，彼此珍惜**。写卡片让不好意思说的感谢有了出口；诺亚说分到同一寝室真好，直接回扣初遇。 | [festival.ts · blossom](../src/content/locales/zh-CN/events/festival.ts#L25) |
| 05-16 | 巧工日 | +2 | 无此活动 | 无此活动 | **分享本事，友善往返**。教绳结的人不收东西，只请以后教给别人，形成可传下去的善意。 | [festival.ts · craft](../src/content/locales/zh-CN/events/festival.ts#L34) |
| 06-21 | 长昼节 | +2 | +3 | +3 | **闲适，允许自己歇一会儿**。留座、凉茶和纸扇把奔忙暂时放下，约会的重点是愿意陪伴。 | [festival.ts · midsummer](../src/content/locales/zh-CN/events/festival.ts#L39) |
| 07-07 | 清河节 | +2 | +3 | +3 | **亲切，生活里的小传统**。洗水壶、编蓝绳与童年笑话提供轻柔的日常连接，不要求走进危险河道。 | [festival.ts · river](../src/content/locales/zh-CN/events/festival.ts#L48) |
| 08-12 | 寄信日 | +1 | +3 | +2 | **想念，也相信能有回音**。公共活动仍有暂时送不到的信；诺亚的做饭趣事更轻快，莉娜的停笔出神保留惦念。 | [festival.ts · letters](../src/content/locales/zh-CN/events/festival.ts#L57) |

## 数据与使用边界

- [打开情绪曲线](story-emotion-curve.html)。独立页面、评分数据和本报告一起保存在项目中，不依赖聊天记录或临时目录。首次打开图表需联网加载固定版本的绘图库。
- 原始分段和评分保存在 [story-emotion-data.json](story-emotion-data.json)，便于以后修改正文后逐项重评。
- 修改评分后，在项目根目录执行 `npm run docs:emotion`，会校验正文定位，并同步更新曲线内嵌数据与本报告。需要 Python 3 和 Node.js。
- 整体判断与调整建议也在 [生成脚本](../scripts/build-story-emotion-review.py) 中维护；修改正文或路线后，需要人工复核相应评分及这些判断，脚本不会自动理解新剧情。
- 不对这些分数取全剧总分；平均值会把灾难与团聚抵消，也无法反映22处修复所占的实际时长。
- 本次仅增加分析与展示，不修改游戏正文、任务条件、数值、资源、存档或分支后果。
