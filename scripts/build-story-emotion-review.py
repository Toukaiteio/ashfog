from pathlib import Path
from html import escape, unescape
import json
import re

repo = Path(__file__).resolve().parents[1]
dataset_path = repo / 'docs/story-emotion-data.json'
data = json.loads(dataset_path.read_text(encoding='utf-8'))
chart_path = repo / 'docs/story-emotion-curve.html'
chart = chart_path.read_text(encoding='utf-8')
frame_match = re.search(r'(?P<prefix><iframe\b[^>]*\bdata-srcdoc=")(?P<document>[^"]*)(?P<suffix>")', chart)
assert frame_match, 'Missing standalone chart frame; keep docs/story-emotion-curve.html in the repository.'
frame = unescape(frame_match['document'])
data_pattern = r'(<script id="ashfog-emotion-data" type="application/json">).*?(</script>)'
assert len(re.findall(data_pattern, frame, re.S)) == 1, 'Expected exactly one chart dataset.'

def signed(value):
    return f'+{value}' if value > 0 else str(value).replace('-', '−')

def source_for(row, section):
    if section == 'encounters':
        return 'src/content/locales/zh-CN/events/ai_encounters.ts', row['id']
    if section == 'festivals':
        return 'src/content/locales/zh-CN/events/festival.ts', row['id']
    return row['file'], row['key']

def source_link(row, section):
    filename, key = source_for(row, section)
    source = (repo / filename).read_text(encoding='utf-8')
    pattern = rf'\b{re.escape(key)}\s*[:=]'
    match = re.search(pattern, source)
    assert match, f'Missing source anchor {filename}: {key}'
    line = source[:match.start()].count('\n') + 1
    return f'[{Path(filename).name} · {key}](../{filename}#L{line})'

all_ids = []
for section in ['main', 'side', 'encounters', 'festivals']:
    for row in data[section]:
        assert isinstance(row['score'], int) and -5 <= row['score'] <= 5
        assert row['reason'] and row['tone'] and row['title']
        source_link(row, section)
        all_ids.append(row['id'])
assert len(all_ids) == len(set(all_ids))
assert [row['order'] for row in data['main']] == list(range(1, len(data['main']) + 1))
encounter_source = (repo / 'src/content/encounters/definitions.ts').read_text(encoding='utf-8')
assert {row['id'] for row in data['encounters']} == set(re.findall(r"\{ id: '([^']+)', area:", encounter_source))
festival_source = (repo / 'src/core/systems/festivals.ts').read_text(encoding='utf-8')
calendar_source = (repo / 'src/core/calendar.ts').read_text(encoding='utf-8')
for row in data['festivals']:
    assert row['id'] in festival_source or row['id'] in calendar_source
    for field in ['noah', 'lina']:
        assert row[field] is None or isinstance(row[field], int) and -5 <= row[field] <= 5
    assert (row['noah'] is None) == (row['lina'] is None)
for branch in data['parting'].values():
    for point_id, update in branch['points'].items():
        original = next(row for row in data['main'] if row['id'] == point_id)
        patched = {**original, **update}
        assert -5 <= patched['score'] <= 5
        source_link(patched, 'main')

lines = [
    '# 当前剧情情绪评分与节奏评估',
    '',
    '这是一份基于当前项目正文的编辑评估，不是玩家测试结果。分数表示该段给玩家留下的主导情绪方向，不表示文笔质量、玩法难度或情绪强度。不同玩家对同一场景的感受可能不同，整数只用于对照节奏，不应当作精密测量。',
    '',
    '## 阅读口径',
    '',
    f"- 范围：序章与当前主线任务，拆为{len(data['main'])}个情绪段；另评{len(data['side'])}项角色支线或条件分支、{len(data['encounters'])}个地区偶遇和{len(data['festivals'])}个节日。当前已经接入、尚待作者审阅的AI续写也计入。",
    '- 主曲线参考：救回并照顾诺亚，达到好感条件并接受分别前的亲吻，再完成返乡、白杨镇修复、三地联络与回校。诺亚照护与部分家庭日常是这条参考路线选入的可选内容，不是主线硬门槛。',
    '- 顺序：按叙事推进安排；校园观测、配药和各处修复可以交叉进行。横轴的每一段等距，不代表相同字数或相同游玩时间。22处校园设施合并为一个修复段，因此实际游玩时这一段可能比曲线上显得更长。',
    '- 分支：接受、婉拒和普通告别互斥。多重承诺败露也不是主线必经。支线、偶遇与节日没有统一触发顺序，不串成假定所有人都会经历的主线。',
    '- 边界：通用战斗、搜刮和重复制作只在影响所在段落时考虑，不逐次打分。旧版本撤离遇袭卡保留在兼容代码中，当前新游戏不再由跨日自动推进，因此不把它算作现行主线中段的强制第二次灾难。',
    '',
    '## 评分尺度',
    '',
    '| 分数 | 情绪锚点 |',
    '| --- | --- |',
]
for score, label in data['meta']['anchors'].items():
    lines.append(f'| {signed(int(score))} | {label} |')
lines += [
    '',
    '例如救援有很强的情绪强度，但只要人仍昏迷、危险尚未解除，就可能是负分；平静上课的强度不高，却可以是温暖的正分。追思日的负分也不意味着这段不好。',
    '',
    '## 整体判断',
    '',
    '当前故事的主导基调是：在灾难中靠相互照顾，一点点把可生活的地方找回来。早期靠失散与救援制造落差，中期靠分别、团聚和家乡修复兑现感情，后期偏重可靠的协作与责任交接，最后回到终于能安心上课的身份感。',
    '',
    '1. **开篇落差最强。** 从面包、奶糖和被接纳，跌到塔爆与失散，是当前最清楚的一次安全感崩塌。诺亚苏醒把这次下坠接住，构成早期完整的情感往返。',
    '2. **家门口的团聚最有积累。** 担心父母从校园恢复后开始，经过返乡登记、慢速徒步与分别才兑现；旧碗、袖口和没擦完的杯子让情感落在具体关系里。',
    '3. **诺亚的分别是玩家可改变的明显转折。** 接受时先到+4再回到−2，婉拒时两段都为−3，普通告别是+2到−1。不能把其中一条当成所有玩家的固定体验。',
    '4. **后半段的温暖成立，但重复较多。** 校园修复、白杨镇修复与青河站修灯都经历发现故障、设备用灯、隔离、验收的过程。实作对象改变了，主导感受仍常是审慎操作与小幅放心。玩家若对维修玩法不敏感，可能比文字曲线更早感到单调。',
    '5. **悬疑扩大，情绪代价却还没明显扩大。** 塔内记录推翻灾难起点、试走时灯夹松动，当前都被专业处置很快接住。它们能带来好奇，尚未产生与具体人物的新矛盾、失去或艰难修复相当的情感下探。',
    '6. **结尾适合作为阶段收束。** 值班员主动接过信件、霍尔留意停灯记录、主角终于翻开课本，兑现的是有人分担后的松气。黑雾起源仍未解开，所以它不是全剧终局的胜利。',
    '',
    '## 若之后调整剧情，优先看哪里',
    '',
    '- 先保留已经奏效的诺亚照护、父母团聚与课堂收束。当前缺的不是再多一场同样的维修成功。',
    '- 三地联络后可考虑一段与已认识人物直接有关的分歧：例如对停走条件、该由谁承担风险、或某封不能轻易代人作答的信产生不同意见。让人物有各自坚持，比再加一次突然坏灯更能改变情感节奏。这里仅是后续方向，本次没有添加剧情。',
    '- 灯闪溯源可以继续保留严谨调查，但下一步线索最好改变某段关系或某个人的决定；不能仅靠文件告诉玩家谜团更大。',
    '- 先送灯或先送药与家信，目前是0分的责任取舍，玩法收益清楚。若希望玩家更记得选择，可补一名具体收件人或接班人的后续反应；无需用无预警死亡惩罚玩家。',
    '- 地区偶遇大多是+1至+3的轻度互助，能提供呼吸空间，无法保证每个玩家都会遇到，也难以承担主线转折。节日中的追思日保留必要的哀思，其他节日多是温暖变体。',
    '- 不追求机械地每章一高一低，也不为曲线好看而强加惨剧。要判断的是：新的情绪有没有新的对象、新的关系变化和足够的积累。',
    '',
    f"## 主线参考路线：{len(data['main'])}段",
    '',
    '| 段落 | 章节 | 情节 | 评分 | 主导情绪与依据 | 正文定位 |',
    '| --- | --- | --- | --- | --- | --- |',
]
for row in data['main']:
    note = f" 条件：{row['condition']}" if row.get('condition') else ''
    lines.append(f"| {row['order']} | {row['chapter']} | {row['title']} | {signed(row['score'])} | **{row['tone']}**。{row['reason']}{note} | {source_link(row, 'main')} |")
lines += ['', '## 岔路口回应的替代评分', '', '| 回应 | 第24段 | 第25段 | 情绪后果 |', '| --- | --- | --- | --- |']
for branch in data['parting'].values():
    first = branch['points']['m24']
    second = branch['points']['m25']
    lines.append(f"| {branch['label']} | {signed(first['score'])} | {signed(second['score'])} | {first['reason']}{second['reason']} |")
lines += ['', '无诺亚路线不沿用本参考曲线中救援、苏醒、亲吻的分数。若需要对比整条无诺亚路线，应另外剔除这些段落重排，而不是把缺失情节当成0分。', '']
for section, heading in [('side', f"角色支线与条件分支：{len(data['side'])}项"), ('encounters', f"地区偶遇：{len(data['encounters'])}项")]:
    lines += [f'## {heading}', '', '| 情节 | 分组 | 评分 | 主导情绪与依据 | 正文定位 |', '| --- | --- | --- | --- | --- |']
    for row in data[section]:
        note = f" 条件：{row['condition']}" if row.get('condition') else ''
        lines.append(f"| {row['title']} | {row['group']} | {signed(row['score'])} | **{row['tone']}**。{row['reason']}{note} | {source_link(row, section)} |")
    lines.append('')
lines += [f"## 节日：{len(data['festivals'])}项", '', '按开局9月起的一年顺序排列；公共活动、诺亚约会、莉娜约会分别评分。约会包含好友或伴侣共用的节日正文，伴侣结尾可能略增暖意，但不据此机械加分。地点节日景象作为当天气氛的一部分考虑，不把128条地点变体当作128个独立剧情转折。', '', '| 日期 | 节日 | 公共活动 | 诺亚约会 | 莉娜约会 | 主导情绪与依据 | 正文定位 |', '| --- | --- | --- | --- | --- | --- | --- |']
for row in data['festivals']:
    noah = '无此活动' if row['noah'] is None else signed(row['noah'])
    lina = '无此活动' if row['lina'] is None else signed(row['lina'])
    lines.append(f"| {row['date']} | {row['title']} | {signed(row['score'])} | {noah} | {lina} | **{row['tone']}**。{row['reason']} | {source_link(row, 'festivals')} |")
lines += ['', '## 数据与使用边界', '', '- [打开情绪曲线](story-emotion-curve.html)。独立页面、评分数据和本报告一起保存在项目中，不依赖聊天记录或临时目录。首次打开图表需联网加载固定版本的绘图库。', '- 原始分段和评分保存在 [story-emotion-data.json](story-emotion-data.json)，便于以后修改正文后逐项重评。', '- 修改评分后，在项目根目录执行 `npm run docs:emotion`，会校验正文定位，并同步更新曲线内嵌数据与本报告。需要 Python 3 和 Node.js。', '- 整体判断与调整建议也在 [生成脚本](../scripts/build-story-emotion-review.py) 中维护；修改正文或路线后，需要人工复核相应评分及这些判断，脚本不会自动理解新剧情。', '- 不对这些分数取全剧总分；平均值会把灾难与团聚抵消，也无法反映22处修复所占的实际时长。', '- 本次仅增加分析与展示，不修改游戏正文、任务条件、数值、资源、存档或分支后果。', '']
(repo / 'docs/STORY_EMOTION_REVIEW.md').write_text('\n'.join(lines), encoding='utf-8')
payload = json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')
frame = re.sub(data_pattern, lambda match: match[1] + payload + match[2], frame, flags=re.S)
chart = chart[:frame_match.start('document')] + escape(frame, quote=True) + chart[frame_match.end('document'):]
chart_path.write_text(chart, encoding='utf-8')
embedded = re.search(r'<script id="ashfog-emotion-data" type="application/json">(.*?)</script>', frame, re.S)
assert embedded and json.loads(embedded[1]) == data
module = re.search(r'<script type="module">(.*?)</script>', frame, re.S).group(1)
cache = repo / '.cache'
cache.mkdir(exist_ok=True)
(cache / 'story-emotion-module.mjs').write_text(module, encoding='utf-8')
print(json.dumps({'rows': {key: len(data[key]) for key in ['main', 'side', 'encounters', 'festivals']}, 'source_anchors': 'all verified', 'chart_bytes': chart_path.stat().st_size, 'chart': str(chart_path), 'review': str(repo / 'docs/STORY_EMOTION_REVIEW.md')}, ensure_ascii=False))
