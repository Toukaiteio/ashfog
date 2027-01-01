import { readFile, mkdir, writeFile } from 'node:fs/promises';
import ts from 'typescript';

// 从游戏实际读取的语言文件导出，审稿正文与游戏内正文共用同一份文本。
const localePath = 'src/content/locales/zh-CN/events/ai_homecoming.ts';
const sourcePath = 'src/content/homecoming/story.ts';
const importData = async (path) => {
  const source = await readFile(path, 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
};
const { default: text } = await importData(localePath);
const schedules = await importData('src/content/homecoming/schedules.ts');
const story = ts.createSourceFile(sourcePath, await readFile(sourcePath, 'utf8'), ts.ScriptTarget.Latest, true);
const scenes = new Map();
const visit = (node) => {
  if (ts.isCallExpression(node) && node.expression.getText(story) === 'beat' && ts.isStringLiteral(node.arguments[0]) && ts.isObjectLiteralExpression(node.arguments[1])) {
    const id = node.arguments[0].text;
    const prop = node.arguments[1].properties.find(p => p.name?.getText(story) === 'lines');
    if (prop && ts.isPropertyAssignment(prop) && ts.isArrayLiteralExpression(prop.initializer)) {
      scenes.set(id, prop.initializer.elements.map(line => ts.isStringLiteral(line)
        ? { key: line.text } : { key: line.elements[0].text, condition: line.elements[1].getText(story) }));
    }
  }
  ts.forEachChild(node, visit);
};
visit(story);
const groups = [
  ['一、校园恢复以后，准备回家', ['plan', 'depart']],
  ['二、校园修复期间可以结识的人', ['meet_mira', 'mira_chat', 'meet_rowan', 'rowan_chat']],
  ['三、沿路返乡，在岔路口分别', ['take_road', 'part_noah', 'continue_alone']],
  ['四、推开家门，确认父母平安', ['reunion', 'mother', 'father', 'home_meal']],
  ['五、和镇民一起查清白杨镇的故障', ['register', 'selma', 'trace', 'town_supplies', 'shelter', 'isolate']],
  ['六、家乡重新安定下来', ['restore', 'town_water', 'tell_family']],
  ['七、前往青河镇，和诺亚重逢', ['visit_noah', 'reunite_noah', 'invite_noah', 'noah_stay']],
  ['八、后续往返的道路', ['return_school', 'city_to_poplar', 'back_poplar']],
];
const lines = [
  '# 返乡篇剧情草稿', '',
  '本稿接续校园魔力塔恢复之后的剧情，正文依据 `WRITING_GUIDE.md` 的第一人称叙述、日常动作和自然对话展开。所有正文来自游戏实际使用的语言文件；修改后可运行 `node scripts/export-homecoming-draft.mjs` 重新导出。本稿仍作为 AI 续写内容标识，等待作者审阅。', '',
  '## 阶段范围与分支', '',
  '- 校园已经恢复，但主人公亲眼看见校外远处仍有黑雾移动，因此惦记家中父母，决定登记返乡。列车没有恢复，城际行程需要清晨随护送队出发，并结算数小时的路程。',
  '- 诺亚已经康复时，会和主人公走过前半段路，在有各自返乡队伍接应的岔口交换住址、暂时分别。失联、昏迷或永久离场的既有分支不会被强行改写。',
  '- 主人公先和父母团聚，再通过值班记录、老井调查、避难处备用灯、断开镇外故障线路、恢复镇内供魔，完成白杨镇的小任务。供水、领粮、轮班和消息登记随之恢复，镇外地区依旧有待探索。',
  '- 白杨镇安定后，持有诺亚地址的路线开放青河镇寻访。重逢后可以邀请诺亚再同行，也可以让他先陪家人，之后仍能回来找他。青河镇本身的黑雾问题留给下一阶段展开。', '',
  '## 新增人物', '', '| 人物 | 身份与剧情作用 |', '| --- | --- |',
  ...Object.values(text.npc).map(npc => `| ${npc.name} | ${npc.desc} |`), '',
];
for (const [title, ids] of groups) {
  lines.push(`## ${title}`, '');
  for (const id of ids) {
    lines.push(`### 选项：${text.action[id]}`, '');
    for (const line of scenes.get(id) ?? []) {
      if (line.condition) {
        const condition = line.condition === 'noahCanTravel' ? '诺亚已经苏醒且能够随队返乡'
          : line.condition.includes('not: noahCanTravel') ? '诺亚当前不随队返乡'
          : line.condition === 'travelNoah' ? '诺亚正在同行'
          : '此前已在岔路口与诺亚分别，持有他留下的地址';
        lines.push(`（条件：${condition}。）`, '');
      }
      lines.push(text[line.key], '');
    }
  }
  if (title.startsWith('四、')) lines.push(`### 选项：${text.action.home_sleep}`, '', text.home_sleep, '');
}
lines.push('## 地点的首次到达与恢复后重访', '');
for (const [id, body] of Object.entries(text.node)) {
  lines.push(`### ${text.location[id]}`, '', body, '');
  if (text.revisit[id]) lines.push('恢复以后再次到达：', '', text.revisit[id], '');
}
lines.push('## NPC 时刻表与互动约定', '',
  '米拉和罗文的结识选项分别在完成首次接线实践、首次配药后出现，正式结识后进入人物列表和图鉴。米拉下午在棚屋修灯、罗文下午在南门工作时也可以交谈。父母和瑟玛老师按日程出现在家中、图书馆或集市，聊天入口要求当时在场。', '',
  '艾琳昏迷时全天留在 304；醒来后先以寝室休息、短时下楼用餐和走廊活动为主；校园恢复后才逐渐去自习室和药圃。莉娜照护艾琳的日程优先于摆摊，校园恢复后另有午饭、记账和收摊的时间。霍尔老师恢复授课、检修与轮班，薇拉老师在校医室、宿舍和休息室之间按班次活动；两人不在大厅时，不再提供该处的日常服务。已开始的多段对话仍可读完。', '',
  '诺亚准备返乡时在清晨六点到十点去南门等候，之后若错过出发便回寝室准备第二天的补给。途中离队是平安探亲，保留原有态度和随身口袋；去青河镇相见并正式邀请以前，不会隔空回到队伍，也不会在学校触发要求本人在场的晨间剧情。', '',
);
for (const [name, schedule] of [['米拉', schedules.MIRA_SCHEDULE], ['罗文康复后', schedules.ROWAN_SCHEDULE], ['妈妈团聚后', schedules.MOTHER_SCHEDULE], ['爸爸团聚后', schedules.FATHER_SCHEDULE], ['瑟玛老师', schedules.SELMA_SCHEDULE]]) {
  lines.push(`### ${name}`, '', '| 时段 | 活动 |', '| --- | --- |', ...schedule.slots.map(slot => `| ${slot.start}–${slot.end} | ${slot.activity} |`), '');
}
lines.push('## 继续写作的衔接', '',
  '下一阶段可以从青河镇收到的求助和沿河损坏的道路继续展开。白杨镇只恢复本镇的线路和生活秩序，奥兰市区、镇外农庄、沿河地区仍有黑雾；不让一次恢复供魔解决全世界的问题。每到一处，先让主人公认识当地的人、看见他们的实际困难，再通过探索、协作和可交接的安排逐步恢复当地生活。', '',
);
await mkdir('docs', { recursive: true });
await writeFile('docs/HOMECOMING_DRAFT.md', lines.join('\n'), 'utf8');
console.log(`已导出 docs/HOMECOMING_DRAFT.md（${lines.join('\n').length} 字符）`);
