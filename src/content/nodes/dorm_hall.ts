import type { Condition, EventNode, Effect } from '../../core/types';

const P = 'explore.node.dorm_hall';
const N = 'npc.hall';

const backToRoom: Effect = { type: 'gotoNode', nodeId: 'dorm_hub' };

/** 大厅空闲态：任意角色处于初遇对话中、莉娜货物列表打开或支线剧情推进中时，隐藏其余大厅选项。 */
const hallIdle: Condition = {
  all: [
    { not: { hasFlag: 'horl_intro_open' } },
    { not: { hasFlag: 'vera_intro_open' } },
    { not: { hasFlag: 'lina_intro_open' } },
    { not: { hasFlag: 'lina_goods_open' } },
    { not: { hasFlag: 'lina_ailin_flow' } },
    { not: { hasFlag: 'horl_intro_stage', equals: 'referred' } },
  ],
};

const withIdle = (...conds: Condition[]): Condition => ({ all: [hallIdle, ...conds] });

const fogNotAsked: Condition = { not: { hasFlag: 'horl_asked_fog_lamp' } };
const horlFogReply = ['npc.story.hall_horl_fog_1', 'npc.story.hall_horl_fog_2'];
const horlFogEffects: Effect[] = [
  { type: 'setFlag', key: 'horl_asked_fog_lamp', value: true },
  { type: 'unlockGlossary', entryId: 'term:ash_erosion' },
  { type: 'unlockGlossary', entryId: 'term:lamp_shelter' },
  { type: 'unlockAchievement', id: 'ach_listen_teacher' },
];

const noahInComa: Condition = {
  all: [{ npcStatus: 'noah', equals: 'coma' }, { not: { hasFlag: 'noah_permanently_removed' } }],
};
const canAskVeraAboutNoah: Condition = {
  all: [noahInComa, { not: { hasFlag: 'vera_checked_noah' } }],
};
const meetVera: Effect[] = [
  { type: 'setFlag', key: 'vera_known', value: true },
  { type: 'setNpcMet', npcId: 'vera', met: true },
  { type: 'unlockGlossary', entryId: 'npc:vera' },
];
const veraNoahReply = [
  'npc.story.hall_vera_noah_1',
  'npc.story.hall_vera_noah_2',
  'npc.story.hall_vera_noah_3',
  'npc.story.hall_vera_noah_4',
  'npc.story.hall_vera_noah_5',
];
const veraNoahEffects: Effect[] = [
  { type: 'setFlag', key: 'vera_checked_noah', value: true },
  { type: 'unlockRecipe', recipeId: 'craft_fog_cure' },
  { type: 'acceptQuest', questId: 'side_vera_cure' },
  {
    type: 'updateRegionIntel',
    regionId: 'dorm_outskirts',
    intelLevel: 'rumored',
    rumoredFog: 'low',
    noteKey: 'explore.intel.rumored_outskirts_note',
  },
];

const inAilinStage = (stage: string): Condition => ({ hasFlag: 'lina_ailin_stage', equals: stage });
const linaAilinBefore: Condition = {
  not: {
    any: [inAilinStage('active'), inAilinStage('completed'), inAilinStage('refused')],
  },
};
const linaAilinActive: Condition = inAilinStage('active');
const linaAilinCompleted: Condition = inAilinStage('completed');
const linaAilinRefused: Condition = inAilinStage('refused');
const linaCaringAilin: Condition = {
  all: [inAilinStage('completed'), { npcStatus: 'ailin', equals: 'coma' }],
};
const linaInHall: Condition = { npcAtLocation: 'lina', locationId: 'dorm_hall' };
const linaStallOpen: Condition = { not: linaCaringAilin };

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
      afterTextEffects: [
        { type: 'setFlag', key: 'horl_known', value: true },
        { type: 'setNpcMet', npcId: 'horl', met: true },
        { type: 'unlockGlossary', entryId: 'npc:horl' },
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
      condition: {
        all: [{ hasFlag: 'horl_intro_open' }, { not: { hasFlag: 'horl_intro_stage', equals: 'referred' } }],
      },
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        {
          type: 'emitLog',
          style: 'narrative',
          keys: [
            `${N}.horl.intro_ask_name`,
            'npc.story.hall_horl_refer_1',
            'npc.story.hall_horl_refer_2',
            'npc.story.hall_horl_refer_3',
          ],
        },
        { type: 'setFlag', key: 'horl_intro_stage', value: 'referred' },
      ],
    },
    {
      id: 'horl_intro_dismiss',
      labelKey: `${N}.horl.intro_dismiss`,
      condition: {
        all: [{ hasFlag: 'horl_intro_open' }, { not: { hasFlag: 'horl_intro_stage', equals: 'referred' } }],
      },
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'emitLog', style: 'narrative', key: `${N}.horl.intro_dismiss` },
        { type: 'setFlag', key: 'horl_intro_open', value: false },
      ],
    },
    {
      id: 'horl_intro_ask_fog',
      labelKey: `${N}.horl.intro_ask_fog`,
      condition: { all: [{ hasFlag: 'horl_intro_stage', equals: 'referred' }, fogNotAsked] },
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'emitLog', style: 'narrative', keys: [`${N}.horl.intro_ask_fog`, ...horlFogReply] },
        ...horlFogEffects,
      ],
    },
    {
      id: 'horl_intro_bye',
      labelKey: `${N}.horl.intro_bye`,
      condition: { hasFlag: 'horl_intro_stage', equals: 'referred' },
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'emitLog', style: 'narrative', keys: [`${N}.horl.intro_bye`, 'npc.story.hall_horl_bye_1'] },
        { type: 'setFlag', key: 'horl_intro_open', value: false },
        { type: 'setFlag', key: 'horl_intro_stage', value: 'done' },
      ],
    },

    // ================= 薇拉老师初遇接续 =================
    {
      id: 'vera_intro_ask_doing',
      labelKey: `${N}.vera.intro_ask_doing`,
      condition: { all: [{ hasFlag: 'vera_intro_open' }, { not: { hasFlag: 'vera_known' } }] },
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'emitLog', style: 'narrative', keys: ['npc.story.hall_vera_doing_1', 'npc.story.hall_vera_doing_2'] },
      ],
      afterTextEffects: meetVera,
    },
    {
      id: 'vera_intro_ask_noah',
      labelKey: `${N}.vera.intro_ask_noah`,
      condition: { all: [{ hasFlag: 'vera_intro_open' }, canAskVeraAboutNoah] },
      echoLog: false,
      hideEffectBadges: true,
      effects: [{ type: 'emitLog', style: 'narrative', keys: veraNoahReply }],
      afterTextEffects: [...meetVera, ...veraNoahEffects],
    },
    {
      id: 'vera_intro_bye',
      labelKey: `${N}.vera.intro_bye`,
      condition: { all: [{ hasFlag: 'vera_intro_open' }, { hasFlag: 'vera_known' }] },
      echoLog: false,
      hideEffectBadges: true,
      effects: [{ type: 'setFlag', key: 'vera_intro_open', value: false }],
    },

    // ================= 莉娜初遇接续 =================
    {
      id: 'lina_intro_view_goods',
      labelKey: `${N}.lina.intro_view_goods`,
      condition: { hasFlag: 'lina_intro_open' },
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'setFlag', key: 'lina_intro_open', value: false },
        { type: 'setFlag', key: 'lina_known', value: true },
        { type: 'setNpcMet', npcId: 'lina', met: true },
        { type: 'unlockGlossary', entryId: 'npc:lina' },
        { type: 'setFlag', key: 'lina_goods_open', value: true },
      ],
    },

    // ================= 霍尔老师 =================
    {
      id: 'horl_ask_fog_lamp',
      labelKey: `${N}.horl.ask`,
      npcId: 'horl',
      condition: withIdle({ hasFlag: 'horl_known' }, fogNotAsked),
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'emitLog', style: 'narrative', clearBefore: true, keys: ['npc.story.hall_horl_ask_fog', ...horlFogReply] },
        ...horlFogEffects,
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
        { type: 'emitLog', style: 'narrative', key: `${N}.horl.log_fuel` },
      ],
    },
    {
      id: 'horl_ask_ailin',
      labelKey: `${N}.horl.ask_ailin`,
      npcId: 'horl',
      condition: withIdle(
        { hasFlag: 'horl_known' },
        { timedObjective: 'find_ailin', status: 'active' },
        { npcStatus: 'ailin', equals: 'missing' },
        { not: { hasFlag: 'horl_asked_ailin' } },
      ),
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'setFlag', key: 'horl_asked_ailin', value: true },
        {
          type: 'emitLog',
          style: 'narrative',
          clearBefore: true,
          keys: [
            'npc.story.hall_horl_ailin_1',
            'npc.story.hall_horl_ailin_2',
            'npc.story.hall_horl_ailin_3',
          ],
        },
      ],
    },

    // ================= 薇拉老师 =================
    {
      id: 'vera_check_noah',
      labelKey: `${N}.vera.intro_ask_noah`,
      npcId: 'vera',
      npcIds: ['noah'],
      condition: withIdle({ hasFlag: 'vera_known' }, canAskVeraAboutNoah),
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'setFlag', key: 'vera_intro_open', value: true },
        { type: 'emitLog', style: 'narrative', clearBefore: true, keys: veraNoahReply },
      ],
      afterTextEffects: veraNoahEffects,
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
        noahInComa,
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
    {
      id: 'vera_ask_ailin',
      labelKey: `${N}.vera.ask_ailin`,
      npcId: 'vera',
      condition: withIdle(
        { hasFlag: 'vera_known' },
        { timedObjective: 'find_ailin', status: 'active' },
        { npcStatus: 'ailin', equals: 'missing' },
        { not: { hasFlag: 'vera_asked_ailin' } },
      ),
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'setFlag', key: 'vera_asked_ailin', value: true },
        {
          type: 'emitLog',
          style: 'narrative',
          clearBefore: true,
          keys: [
            'npc.story.hall_vera_ailin_1',
            'npc.story.hall_vera_ailin_2',
            'npc.story.hall_vera_ailin_3',
          ],
        },
      ],
    },

    // ================= 莉娜 =================
    {
      id: 'lina_away_caring',
      labelKey: `${N}.lina.away_caring`,
      npcId: 'lina',
      condition: withIdle({ hasFlag: 'lina_known' }, linaCaringAilin, { not: linaInHall }),
      echoLog: false,
      hideEffectBadges: true,
      effects: [{ type: 'emitLog', style: 'narrative', key: `${N}.lina.log_away_caring` }],
    },
    {
      id: 'lina_passing_care',
      labelKey: `${N}.lina.passing_care`,
      npcId: 'lina',
      condition: withIdle(
        { hasFlag: 'lina_known' },
        linaCaringAilin,
        linaInHall,
        { dayLimitReady: 'lina_passing_hall_day' },
      ),
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'advanceTime', minutes: 10 },
        { type: 'setFlag', key: 'lina_passing_hall_day', value: '__day__' },
        { type: 'modifyNpcAttitude', npcId: 'lina', delta: 2, source: 'lina_passing_hall' },
        { type: 'emitLog', style: 'narrative', keys: [`${N}.lina.log_passing_care_1`, `${N}.lina.log_passing_care_2`] },
      ],
    },
    {
      id: 'lina_ask_campus',
      labelKey: `${N}.lina.ask`,
      npcId: 'lina',
      condition: withIdle(
        { hasFlag: 'lina_known' }, linaStallOpen,
        { not: { any: [linaAilinActive, { timedObjective: 'find_ailin', status: 'active' }] } },
        { not: { hasFlag: 'lina_asked_campus' } },
      ),
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        {
          type: 'emitLog',
          style: 'narrative',
          conditionalKeys: [
            { key: 'npc.story.hall_lina_ask', condition: linaAilinBefore },
            { key: 'npc.story.hall_lina_ask_active', condition: linaAilinActive },
            { key: 'npc.story.hall_lina_ask_completed', condition: linaAilinCompleted },
            { key: 'npc.story.hall_lina_ask_refused', condition: linaAilinRefused },
          ],
        },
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
        linaStallOpen,
        { hasFlag: 'lina_asked_campus' },
        { not: { hasFlag: 'lina_chatted_snacks' } },
      ),
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'advanceTime', minutes: 15 },
        { type: 'setFlag', key: 'lina_chatted_snacks', value: true },
        { type: 'modifyNpcAffection', npcId: 'lina', delta: 5 },
        {
          type: 'emitLog',
          style: 'narrative',
          conditionalKeys: [
            { key: `${N}.lina.log_chat_snacks`, condition: linaAilinBefore },
            { key: `${N}.lina.log_chat_snacks_active`, condition: linaAilinActive },
            { key: `${N}.lina.log_chat_snacks_completed`, condition: linaAilinCompleted },
            { key: `${N}.lina.log_chat_snacks_refused`, condition: linaAilinRefused },
          ],
        },
      ],
    },
    {
      id: 'lina_share_route',
      labelKey: `${N}.lina.share_route`,
      npcId: 'lina',
      condition: withIdle(
        { hasFlag: 'lina_known' },
        linaStallOpen,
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
        {
          type: 'emitLog',
          style: 'narrative',
          conditionalKeys: [
            { key: `${N}.lina.log_share_route`, condition: linaAilinBefore },
            { key: `${N}.lina.log_share_route_active`, condition: linaAilinActive },
            { key: `${N}.lina.log_share_route_completed`, condition: linaAilinCompleted },
            { key: `${N}.lina.log_share_route_refused`, condition: linaAilinRefused },
          ],
        },
      ],
    },
    {
      id: 'lina_open_barter',
      labelKey: `${N}.lina.barter`,
      npcId: 'lina',
      condition: withIdle({ hasFlag: 'lina_known' }, linaStallOpen),
      echoLog: false,
      hideEffectBadges: true,
      effects: [{ type: 'setFlag', key: 'lina_goods_open', value: true }],
    },

    // ================= 莉娜货物列表（单卡容器内选项） =================
    {
      id: 'lina_goods_ask_medicine',
      labelKey: 'lina_ailin.choices.mention_medicine',
      advancesStory: true,
      condition: {
        all: [
          { hasFlag: 'lina_goods_open' },
          { hasFlag: 'vera_checked_noah' },
          noahInComa,
          { not: { hasFlag: 'lina_ailin_begun' } },
        ],
      },
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        {
          type: 'emitLog',
          style: 'narrative',
          clearBefore: true,
          keys: [
            'lina_ailin.story.ask_1',
            'lina_ailin.story.ask_2',
            'lina_ailin.story.ask_3',
            'lina_ailin.story.ask_4',
            'lina_ailin.story.ask_5',
            'lina_ailin.story.ask_6',
          ],
        },
        { type: 'setFlag', key: 'lina_goods_open', value: false },
        { type: 'setFlag', key: 'lina_ailin_begun', value: true },
        { type: 'setFlag', key: 'lina_ailin_flow', value: true },
        { type: 'setFlag', key: 'lina_ailin_stage', value: 'follow' },
      ],
    },
    {
      id: 'lina_goods_close',
      labelKey: 'ui.menu.close',
      condition: { hasFlag: 'lina_goods_open' },
      echoLog: false,
      hideEffectBadges: true,
      effects: [{ type: 'setFlag', key: 'lina_goods_open', value: false }],
    },

    // ================= 莉娜 / 艾琳支线 =================
    {
      id: 'lina_ailin_follow',
      labelKey: 'lina_ailin.choices.follow_girl',
      condition: inAilinStage('follow'),
      advancesStory: true,
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        {
          type: 'emitLog',
          style: 'narrative',
          clearBefore: true,
          keys: [
            'lina_ailin.story.room_1',
            'lina_ailin.story.room_2',
            'lina_ailin.story.room_3',
            'lina_ailin.story.room_4',
            'lina_ailin.story.room_5',
            'lina_ailin.story.room_6',
          ],
        },
        { type: 'setFlag', key: 'lina_ailin_stage', value: 'room' },
      ],
    },
    {
      id: 'lina_ailin_accept',
      labelKey: 'lina_ailin.choices.accept_find',
      condition: inAilinStage('room'),
      advancesStory: true,
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'setNpcStatus', npcId: 'ailin', status: 'missing' },
        {
          type: 'emitLog',
          style: 'narrative',
          clearBefore: true,
          keys: [
            'lina_ailin.story.accept_1',
            'lina_ailin.story.accept_2',
            'lina_ailin.story.accept_3',
            'lina_ailin.story.accept_4',
            'lina_ailin.story.accept_5',
            'lina_ailin.story.accept_6',
            'lina_ailin.story.accept_7',
          ],
        },
        { type: 'autoEquipItem', itemId: 'lina_bracelet' },
        { type: 'setFlag', key: 'lina_ailin_stage', value: 'promise' },
      ],
    },
    {
      id: 'lina_ailin_refuse',
      labelKey: 'lina_ailin.choices.refuse_find',
      condition: inAilinStage('room'),
      advancesStory: true,
      warningKey: 'ui.warning.major_story_impact',
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        {
          type: 'emitLog',
          style: 'narrative',
          clearBefore: true,
          keys: ['lina_ailin.story.refuse_1', 'lina_ailin.story.refuse_2', 'lina_ailin.story.refuse_3'],
        },
        { type: 'modifyNpcAttitude', npcId: 'lina', set: 0, canDemote: true, source: 'lina_ailin_refuse' },
        { type: 'removeNpcPermanently', npcId: 'ailin' },
        { type: 'addItem', itemId: 'fog_cure', count: 2 },
        { type: 'setFlag', key: 'lina_barter_cost_doubled', value: true },
        { type: 'setFlag', key: 'lina_ailin_flow', value: false },
        { type: 'setFlag', key: 'lina_ailin_stage', value: 'refused' },
      ],
    },
    {
      id: 'lina_ailin_promise',
      labelKey: 'lina_ailin.choices.promise_find',
      condition: inAilinStage('promise'),
      advancesStory: true,
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        {
          type: 'emitLog',
          style: 'narrative',
          clearBefore: true,
          keys: ['lina_ailin.story.promise_1', 'lina_ailin.story.promise_2'],
        },
        { type: 'setFlag', key: 'lina_ailin_stage', value: 'go_dorm' },
      ],
    },
    {
      id: 'lina_ailin_go_dorm',
      labelKey: 'lina_ailin.choices.go_dorm',
      condition: inAilinStage('go_dorm'),
      advancesStory: true,
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        {
          type: 'emitLog',
          style: 'narrative',
          clearBefore: true,
          keys: ['lina_ailin.story.road_1', 'lina_ailin.story.road_2'],
        },
        { type: 'setFlag', key: 'lina_ailin_stage', value: 'name' },
      ],
    },
    {
      id: 'lina_ailin_name_unknown',
      labelKey: 'lina_ailin.choices.name_unknown',
      condition: inAilinStage('name'),
      advancesStory: true,
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        {
          type: 'emitLog',
          style: 'narrative',
          clearBefore: true,
          keys: ['lina_ailin.story.name_a_1', 'lina_ailin.story.name_a_2'],
        },
        { type: 'setFlag', key: 'lina_ailin_stage', value: 'enter_dorm' },
      ],
    },
    {
      id: 'lina_ailin_name_known',
      labelKey: 'lina_ailin.choices.name_known',
      condition: inAilinStage('name'),
      advancesStory: true,
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        {
          type: 'emitLog',
          style: 'narrative',
          clearBefore: true,
          keys: [
            'lina_ailin.story.name_b_1',
            'lina_ailin.story.name_b_2',
            'lina_ailin.story.name_b_3',
            'lina_ailin.story.name_b_4',
            'lina_ailin.story.name_b_5',
            'lina_ailin.story.name_b_6',
            'lina_ailin.story.name_b_7',
          ],
        },
        { type: 'modifyNpcAttitude', npcId: 'lina', delta: 8, source: 'lina_ailin_name_known' },
        { type: 'setFlag', key: 'lina_ailin_stage', value: 'enter_dorm' },
      ],
    },
    {
      id: 'lina_ailin_enter_dorm',
      labelKey: 'lina_ailin.choices.enter_dorm',
      condition: inAilinStage('enter_dorm'),
      advancesStory: true,
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'gotoNode', nodeId: 'dorm_hub' },
        {
          type: 'emitLog',
          style: 'narrative',
          clearBefore: true,
          keys: [
            'lina_ailin.story.feed_1',
            'lina_ailin.story.feed_2',
            'lina_ailin.story.feed_3',
            'lina_ailin.story.feed_4',
            'lina_ailin.story.feed_5',
            'lina_ailin.story.feed_6',
            'lina_ailin.story.feed_7',
            'lina_ailin.story.feed_8',
            'lina_ailin.story.feed_9',
            'lina_ailin.story.feed_10',
            'lina_ailin.story.feed_11',
            'lina_ailin.story.feed_12',
          ],
        },
        { type: 'setFlag', key: 'lina_ailin_flow', value: false },
        { type: 'setFlag', key: 'lina_ailin_stage', value: 'active' },
        { type: 'setFlag', key: 'chain_find_ailin_stage', value: 1 },
        { type: 'setNpcStatus', npcId: 'ailin', status: 'missing' },
        { type: 'modifyNoahCorruption', delta: -8 },
        { type: 'startTimedObjective', objectiveId: 'find_ailin' },
      ],
    },

    // ================= 驻地事务（原生选项） =================
    {
      id: 'hall_meet_noah_cooking',
      labelKey: 'npc.noah.meet_hall_cooking',
      npcId: 'noah',
      condition: withIdle(
        { hasFlag: 'noah_awake' },
        { npcStatus: 'noah', equals: 'normal' },
        { not: { hasFlag: 'noah_permanently_removed' } },
        { not: { npcRemoved: 'noah' } },
        { isCompanion: 'noah', equals: false },
        { npcAtLocation: 'noah', locationId: 'dorm_hall' },
        { dayLimitReady: 'noah_hall_cook_day' },
      ),
      echoLog: false,
      hideEffectBadges: true,
      effects: [
        { type: 'advanceTime', minutes: 15 },
        { type: 'setFlag', key: 'noah_hall_cook_day', value: '__day__' },
        { type: 'modifyStat', target: 'hunger', delta: 6 },
        {
          type: 'emitLog',
          style: 'narrative',
          conditionalKeys: [
            { key: 'npc.noah.log_hall_cooking_low_1', condition: { npcAttitude: 'noah', op: 'lt', value: 40 } },
            { key: 'npc.noah.log_hall_cooking_low_2', condition: { npcAttitude: 'noah', op: 'lt', value: 40 } },
            {
              key: 'npc.noah.log_hall_cooking_1',
              condition: { all: [{ npcAttitude: 'noah', op: 'gte', value: 40 }, { npcAttitude: 'noah', op: 'lte', value: 60 }] },
            },
            {
              key: 'npc.noah.log_hall_cooking_2',
              condition: { all: [{ npcAttitude: 'noah', op: 'gte', value: 40 }, { npcAttitude: 'noah', op: 'lte', value: 60 }] },
            },
            {
              key: 'npc.noah.log_hall_cooking_above_1',
              condition: { all: [{ npcAttitude: 'noah', op: 'gt', value: 60 }, { npcAttitude: 'noah', op: 'lt', value: 70 }] },
            },
            {
              key: 'npc.noah.log_hall_cooking_above_2',
              condition: { all: [{ npcAttitude: 'noah', op: 'gt', value: 60 }, { npcAttitude: 'noah', op: 'lt', value: 70 }] },
            },
            {
              key: 'npc.noah.log_hall_cooking_like_1',
              condition: { all: [{ npcAttitude: 'noah', op: 'gte', value: 70 }, { npcAttitude: 'noah', op: 'lt', value: 95 }] },
            },
            {
              key: 'npc.noah.log_hall_cooking_like_2',
              condition: { all: [{ npcAttitude: 'noah', op: 'gte', value: 70 }, { npcAttitude: 'noah', op: 'lt', value: 95 }] },
            },
            { key: 'npc.noah.log_hall_cooking_adore_1', condition: { npcAttitude: 'noah', op: 'gte', value: 95 } },
            { key: 'npc.noah.log_hall_cooking_adore_2', condition: { npcAttitude: 'noah', op: 'gte', value: 95 } },
          ],
        },
        { type: 'modifyNpcAttitude', npcId: 'noah', delta: 2, source: 'noah_hall_cooking' },
      ],
    },
    {
      id: 'hall_give_gift',
      labelKey: 'dorm.dorm_hub.c_gift',
      condition: withIdle({
        any: [
          { hasItem: 'item_wrapped_dress_box', count: 1 },
          { hasItem: 'milk', count: 1 },
          { hasItem: 'noah_shampoo', count: 1 },
          { hasItem: 'souvenir_badge', count: 1 },
          { hasItem: 'souvenir_mint', count: 1 },
          { hasItem: 'souvenir_bookmark', count: 1 },
        ],
      }),
      openPanel: 'gift',
      echoLog: false,
      hideEffectBadges: true,
      effects: [],
    },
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
