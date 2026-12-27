import type { Condition, EventNode, Effect } from '../../core/types';

const P = 'explore.node.dorm_hall';
const N = 'npc.hall';

const backToRoom: Effect = { type: 'gotoNode', nodeId: 'dorm_hub' };

/** 大厅空闲态：任意角色处于初遇对话中时，隐藏其余大厅选项。 */
const hallIdle: Condition = {
  all: [
    { not: { hasFlag: 'horl_intro_open' } },
    { not: { hasFlag: 'vera_intro_open' } },
    { not: { hasFlag: 'lina_intro_open' } },
  ],
};

const withIdle = (...conds: Condition[]): Condition => ({ all: [hallIdle, ...conds] });

const node: EventNode = {
  id: 'dorm_hall',
  titleKey: `${P}.title`,
  phase: 'world',
  bodyLogStyle: 'narrative',
  onEnterEffects: [
    { type: 'updateRegionIntel', regionId: 'dorm_hall', intelLevel: 'visited' },
  ],
  world: {
    locationKey: `${P}.title`,
    env: [
      { labelKey: 'buff.lamp_shelter.name', keyKey: 'world.env.key.fog', valueKey: 'buff.lamp_shelter.name', icon: 'lamp', tone: 'safe' },
    ],
    intel: [],
    objectives: ['world.obj.main_survive_campus'],
    exits: [
      { labelKey: 'explore.map.dorm_room', targetNodeId: 'dorm_hub', statusKey: 'world.exitStatus.open' },
      { labelKey: 'explore.map.dorm_outskirts', targetNodeId: 'dorm_outskirts', statusKey: 'world.exitStatus.open' },
      { labelKey: 'explore.map.campus_shop', targetNodeId: 'campus_shop', statusKey: 'world.exitStatus.open' },
      { labelKey: 'explore.map.teaching_corridor', targetNodeId: 'teaching_corridor', statusKey: 'world.exitStatus.open' },
      { labelKey: 'expansion.map.shed_yard', targetNodeId: 'region_shed_yard', statusKey: 'world.exitStatus.open' },
      { labelKey: 'expansion.map.clinic_wing', targetNodeId: 'region_clinic_wing', statusKey: 'world.exitStatus.open' },
      { labelKey: 'expansion.map.bleachers', targetNodeId: 'region_bleachers', statusKey: 'world.exitStatus.open' },
    ],
  },
  textKeys: [`${P}.p1`],
  choices: [
    // ================= 初遇搭话（未对话前仅显示这些入口，不带姓名/身份标签） =================
    {
      id: 'hall_talk_horl',
      labelKey: `${N}.horl.talk_stranger`,
      condition: withIdle({ not: { hasFlag: 'horl_known' } }),
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        {
          type: 'emitLog',
          style: 'narrative',
          clearBefore: true,
          keys: [
            'npc.story.hall_horl_intro_1',
            'npc.story.hall_horl_intro_2',
            'npc.story.hall_horl_intro_3',
            'npc.story.hall_horl_intro_4',
          ],
        },
        { type: 'setFlag', key: 'horl_intro_open', value: true },
      ],
    },
    {
      id: 'hall_talk_vera',
      labelKey: `${N}.vera.talk_stranger`,
      condition: withIdle({ not: { hasFlag: 'vera_known' } }),
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        {
          type: 'emitLog',
          style: 'narrative',
          clearBefore: true,
          keys: [
            'npc.story.hall_vera_intro_1',
            'npc.story.hall_vera_intro_2',
            'npc.story.hall_vera_intro_3',
            'npc.story.hall_vera_intro_4',
          ],
        },
        { type: 'setFlag', key: 'vera_intro_open', value: true },
      ],
    },
    {
      id: 'hall_talk_lina',
      labelKey: `${N}.lina.talk_stranger`,
      condition: withIdle({ not: { hasFlag: 'lina_known' } }),
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        {
          type: 'emitLog',
          style: 'narrative',
          clearBefore: true,
          keys: [
            'npc.story.hall_lina_intro_1',
            'npc.story.hall_lina_intro_2',
            'npc.story.hall_lina_intro_3',
            'npc.story.hall_lina_intro_4',
            'npc.story.hall_lina_intro_5',
            'npc.story.hall_lina_intro_6',
          ],
        },
        { type: 'setFlag', key: 'lina_intro_open', value: true },
      ],
    },

    // ================= 霍尔老师初遇接续 =================
    {
      id: 'horl_intro_ask_name',
      labelKey: `${N}.horl.intro_ask_name`,
      condition: { all: [{ hasFlag: 'horl_intro_open' }, { not: { hasFlag: 'horl_known' } }] },
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'emitLog', style: 'narrative', key: `${N}.horl.intro_ask_name` },
        { type: 'setFlag', key: 'horl_intro_open', value: false },
        { type: 'setFlag', key: 'horl_known', value: true },
        { type: 'setNpcMet', npcId: 'horl', met: true },
        { type: 'unlockGlossary', entryId: 'npc:horl' },
      ],
    },
    {
      id: 'horl_intro_dismiss',
      labelKey: `${N}.horl.intro_dismiss`,
      condition: { hasFlag: 'horl_intro_open' },
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'emitLog', style: 'narrative', key: `${N}.horl.intro_dismiss` },
        { type: 'setFlag', key: 'horl_intro_open', value: false },
      ],
    },

    // ================= 薇拉老师初遇接续 =================
    {
      id: 'vera_intro_ask_doing',
      labelKey: `${N}.vera.intro_ask_doing`,
      condition: { hasFlag: 'vera_intro_open' },
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        {
          type: 'emitLog',
          style: 'narrative',
          clearBefore: true,
          keys: ['npc.story.hall_vera_doing_1', 'npc.story.hall_vera_doing_2'],
        },
        { type: 'setFlag', key: 'vera_intro_open', value: false },
        { type: 'setFlag', key: 'vera_known', value: true },
        { type: 'setNpcMet', npcId: 'vera', met: true },
        { type: 'unlockGlossary', entryId: 'npc:vera' },
      ],
    },
    {
      id: 'vera_intro_ask_noah',
      labelKey: `${N}.vera.intro_ask_noah`,
      condition: { hasFlag: 'vera_intro_open' },
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        {
          type: 'emitLog',
          style: 'narrative',
          clearBefore: true,
          keys: [
            'npc.story.hall_vera_noah_1',
            'npc.story.hall_vera_noah_2',
            'npc.story.hall_vera_noah_3',
            'npc.story.hall_vera_noah_4',
            'npc.story.hall_vera_noah_5',
          ],
        },
        { type: 'setFlag', key: 'vera_intro_open', value: false },
        { type: 'setFlag', key: 'vera_known', value: true },
        { type: 'setNpcMet', npcId: 'vera', met: true },
        { type: 'unlockRecipe', recipeId: 'craft_fog_cure' },
        { type: 'unlockGlossary', entryId: 'npc:vera' },
      ],
    },

    // ================= 莉娜初遇接续 =================
    {
      id: 'lina_intro_view_goods',
      labelKey: `${N}.lina.intro_view_goods`,
      condition: { hasFlag: 'lina_intro_open' },
      openPanel: 'barter',
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'setFlag', key: 'lina_intro_open', value: false },
        { type: 'setFlag', key: 'lina_known', value: true },
        { type: 'setNpcMet', npcId: 'lina', met: true },
        { type: 'unlockGlossary', entryId: 'npc:lina' },
      ],
    },

    // ================= 霍尔老师 =================
    {
      id: 'horl_ask_fog_lamp',
      labelKey: `${N}.horl.ask`,
      npcId: 'horl',
      condition: withIdle({ hasFlag: 'horl_known' }, { not: { hasFlag: 'horl_asked_fog_lamp' } }),
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'emitLog', style: 'narrative', keys: ['npc.story.hall_horl_ask_1', 'npc.story.hall_horl_ask_2'] },
        { type: 'emitLog', style: 'narrative', key: `${N}.horl.log_ask` },
        { type: 'setFlag', key: 'horl_asked_fog_lamp', value: true },
        { type: 'unlockGlossary', entryId: 'term:ash_erosion' },
        { type: 'unlockGlossary', entryId: 'term:lamp_shelter' },
        { type: 'unlockAchievement', id: 'ach_listen_teacher' },
        { type: 'modifyNpcAffection', npcId: 'horl', delta: 2 },
      ],
    },
    {
      id: 'horl_fuel_lamp',
      labelKey: `${N}.horl.fuel`,
      npcId: 'horl',
      condition: withIdle(
        { hasFlag: 'horl_known' },
        { hasFlag: 'horl_asked_fog_lamp' },
        { hasItem: 'stone_shard', count: 1 },
      ),
      badges: [{ text: '魔石碎屑 -1 · 续航 +12h', tone: 'arcane' }],
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'removeItem', itemId: 'stone_shard', count: 1 },
        { type: 'modifyLampFuel', hours: 12 },
        { type: 'modifyNpcAffection', npcId: 'horl', delta: 3 },
        { type: 'emitLog', style: 'narrative', key: `${N}.horl.log_fuel` },
      ],
    },

    // ================= 薇拉老师 =================
    {
      id: 'vera_check_noah',
      labelKey: `${N}.vera.check`,
      npcId: 'vera',
      npcIds: ['noah'],
      condition: withIdle(
        { hasFlag: 'vera_known' },
        { npcStatus: 'noah', equals: 'coma' },
        { not: { hasFlag: 'vera_checked_noah' } },
        { not: { hasFlag: 'noah_permanently_removed' } },
      ),
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'emitLog', style: 'narrative', keys: ['npc.story.hall_vera_check_1', 'npc.story.hall_vera_check_2'] },
        { type: 'setFlag', key: 'vera_checked_noah', value: true },
        { type: 'acceptQuest', questId: 'side_vera_cure' },
        { type: 'unlockRecipe', recipeId: 'craft_fog_cure' },
        {
          type: 'updateRegionIntel',
          regionId: 'dorm_outskirts',
          intelLevel: 'rumored',
          rumoredFog: 'low',
          noteKey: 'explore.intel.rumored_outskirts_note',
        },
      ],
    },
    {
      id: 'vera_deliver_cure',
      labelKey: `${N}.vera.deliver`,
      npcId: 'vera',
      npcIds: ['noah'],
      condition: withIdle(
        { hasFlag: 'vera_known' },
        { hasItem: 'herb', count: 1 },
        { hasItem: 'distilled_water', count: 1 },
        { hasFlag: 'vera_checked_noah' },
        { npcStatus: 'noah', equals: 'coma' },
        { not: { hasFlag: 'noah_permanently_removed' } },
      ),
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'removeItem', itemId: 'herb', count: 1 },
        { type: 'removeItem', itemId: 'distilled_water', count: 1 },
        { type: 'advanceTime', minutes: 15 },
        { type: 'modifyNoahCorruption', delta: -40 },
        { type: 'completeQuest', questId: 'side_vera_cure' },
        { type: 'setFlag', key: 'vera_first_order_done', value: true },
        { type: 'unlockRecipe', recipeId: 'craft_fog_cure' },
        { type: 'emitLog', style: 'narrative', keys: ['npc.story.hall_vera_deliver_1', 'npc.story.hall_vera_deliver_2'] },
      ],
    },
    {
      id: 'vera_basic_heal',
      labelKey: `${N}.vera.heal`,
      npcId: 'vera',
      condition: withIdle(
        { hasFlag: 'vera_known' },
        {
          any: [
            { hasFlag: 'vera_checked_noah' },
            { not: { npcStatus: 'noah', equals: 'coma' } },
            { hasFlag: 'noah_permanently_removed' },
          ],
        },
        { stat: 'hp', op: 'lt', value: 60 },
        { cooldownReady: { key: 'vera_last_heal_at', minutes: 720 } },
      ),
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'modifyStat', target: 'hp', delta: 25 },
        { type: 'setFlag', key: 'vera_last_heal_at', value: '__time__' },
        { type: 'emitLog', style: 'narrative', key: `${N}.vera.log_heal` },
      ],
    },

    // ================= 莉娜 =================
    {
      id: 'lina_ask_campus',
      labelKey: `${N}.lina.ask`,
      npcId: 'lina',
      condition: withIdle({ hasFlag: 'lina_known' }, { not: { hasFlag: 'lina_asked_campus' } }),
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'emitLog', style: 'narrative', key: 'npc.story.hall_lina_ask' },
        { type: 'setFlag', key: 'lina_asked_campus', value: true },
        { type: 'setNpcMet', npcId: 'lina', met: true },
        { type: 'modifyNpcAffection', npcId: 'lina', delta: 2 },
        {
          type: 'updateRegionIntel',
          regionId: 'dorm_outskirts',
          intelLevel: 'rumored',
          rumoredFog: 'low',
          noteKey: 'explore.intel.rumored_outskirts_note',
        },
        {
          type: 'updateRegionIntel',
          regionId: 'campus_shop',
          intelLevel: 'rumored',
          rumoredFog: 'low',
          noteKey: 'explore.intel.rumored_shop_note',
        },
        {
          type: 'updateRegionIntel',
          regionId: 'teaching_corridor',
          intelLevel: 'rumored',
          rumoredFog: 'high',
          noteKey: 'explore.intel.rumored_corridor_note',
        },
      ],
    },
    {
      id: 'lina_chat_snacks',
      labelKey: `${N}.lina.chat_snacks`,
      npcId: 'lina',
      condition: withIdle(
        { hasFlag: 'lina_known' },
        { hasFlag: 'lina_asked_campus' },
        { not: { hasFlag: 'lina_chatted_snacks' } },
      ),
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'advanceTime', minutes: 15 },
        { type: 'setFlag', key: 'lina_chatted_snacks', value: true },
        { type: 'modifyNpcAffection', npcId: 'lina', delta: 5 },
        { type: 'emitLog', style: 'narrative', key: `${N}.lina.log_chat_snacks` },
      ],
    },
    {
      id: 'lina_share_route',
      labelKey: `${N}.lina.share_route`,
      npcId: 'lina',
      condition: withIdle(
        { hasFlag: 'lina_known' },
        { hasFlag: 'lina_chatted_snacks' },
        { not: { hasFlag: 'lina_shared_route' } },
      ),
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'advanceTime', minutes: 15 },
        { type: 'setFlag', key: 'lina_shared_route', value: true },
        { type: 'addItem', itemId: 'rations', count: 1 },
        { type: 'addItem', itemId: 'mat_tape', count: 1 },
        { type: 'modifyNpcAffection', npcId: 'lina', delta: 7 },
        { type: 'emitLog', style: 'narrative', key: `${N}.lina.log_share_route` },
      ],
    },
    {
      id: 'lina_open_barter',
      labelKey: `${N}.lina.barter`,
      npcId: 'lina',
      condition: withIdle({ hasFlag: 'lina_known' }),
      openPanel: 'barter',
      echoLog: false,
      hideEffectBadges: true,
      effects: [], // 由 UI 打开极简交换列表弹窗
    },

    // ================= 驻地事务（原生选项） =================
    {
      id: 'hall_bulletin',
      labelKey: 'expansion.hall.open_board',
      condition: hallIdle,
      openPanel: 'bulletin',
      echoLog: false,
      hideEffectBadges: true,
      effects: [],
    },

    {
      id: 'hall_ask_noah_estranged',
      labelKey: `${P}.c_ask_noah_estranged`,
      npcId: 'noah',
      npcIds: ['horl', 'lina'],
      condition: withIdle(
        { hasFlag: 'horl_known' },
        { hasFlag: 'lina_known' },
        { hasFlag: 'noah_permanently_removed' },
        { questStatus: { questId: 'side_find_noah_estranged', equals: 'active' } },
        { not: { hasFlag: 'noah_estranged_search_failed' } },
      ),
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'advanceTime', minutes: 20 },
        { type: 'emitLog', style: 'narrative', keys: [`${P}.ask_noah_1`, `${P}.ask_noah_2`, `${P}.ask_noah_3`, `${P}.ask_noah_4`] },
        { type: 'failQuest', questId: 'side_find_noah_estranged' },
        { type: 'setFlag', key: 'noah_estranged_search_failed', value: true },
      ],
    },
    {
      id: 'hall_back_to_room',
      labelKey: 'buff.actions.return_room',
      condition: hallIdle,
      echoLog: false,
      hideEffectBadges: true,
      effects: [backToRoom],
    },
  ],
};

export default node;
