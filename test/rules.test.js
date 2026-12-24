/**
 * 《出包魔法师》Abraca...what? 官方规则完整回归测试集
 * 覆盖：36 块咒语石分布、2-5 人局开局配置、1-8 号咒语全效果、递增连击约束、
 * 1 号巨龙骰子反噬、牌库抽干补牌、猫头鹰秘密石计分、清空/击杀/多杀/自爆计分、8 分终局与平分判定
 */

const assert = require('assert');
const {
  MAX_LIFE,
  WIN_SCORE,
  HAND_SIZE,
  SECRET_COUNT,
  DIE_FACES,
  INITIAL_REVEAL_BY_PLAYERS,
  SPELLS
} = require('../server/data');
const {
  createGameState,
  handleAction,
  buildClientView
} = require('../server/engine');

function makePlayers(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: `p${i + 1}`,
    name: `法师${i + 1}`,
    isBot: false,
    avatarColor: '#f59e0b'
  }));
}

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

console.log('=== 《出包魔法师》Abraca...what? 官方规则测试 ===');

// 1. 36 块咒语石与 6 面 1~3 魔法骰配置
test('36 块咒语石按 #1×1 .. #8×8 分布且魔法骰为 [1,1,2,2,3,3]', () => {
  assert.strictEqual(SPELLS.length, 8);
  let sum = 0;
  for (let i = 0; i < 8; i++) {
    assert.strictEqual(SPELLS[i].id, i + 1);
    assert.strictEqual(SPELLS[i].count, i + 1);
    sum += SPELLS[i].count;
  }
  assert.strictEqual(sum, 36);
  assert.deepStrictEqual(DIE_FACES, [1, 1, 2, 2, 3, 3]);
  assert.strictEqual(MAX_LIFE, 6);
  assert.strictEqual(HAND_SIZE, 5);
  assert.strictEqual(SECRET_COUNT, 4);
  assert.strictEqual(WIN_SCORE, 8);
});

// 2. 2–5 人局官方开局设置
test('2–5 人局开局：6 血、5 手牌、4 秘密石、精确明置（12/6/0/0）与总石数守恒', () => {
  const expectedDraw = { 2: 10, 3: 11, 4: 12, 5: 7 };
  for (const n of [2, 3, 4, 5]) {
    const g = createGameState(makePlayers(n), { starterIndex: 0 });
    const revealed = Object.values(g.boardSlots).reduce((acc, arr) => acc + arr.length, 0);
    assert.strictEqual(revealed, INITIAL_REVEAL_BY_PLAYERS[n], `${n}人局初始明置错误`);
    assert.strictEqual(g.secretPool.length, 4);
    assert.strictEqual(g.drawPile.length, expectedDraw[n], `${n}人局牌库余量错误`);
    assert.strictEqual(g.players.length, n);
    for (const p of g.players) {
      assert.strictEqual(p.life, 6);
      assert.strictEqual(p.hand.length, 5);
      assert.strictEqual(p.owlStones.length, 0);
    }
    assert.strictEqual(revealed + g.secretPool.length + n * 5 + g.drawPile.length, 36);
  }
});

// 3. 1–8 号全部咒语效果
test('#1 古代巨龙：掷骰 1-3 对所有其他玩家造成等量伤害，施法者不受伤', () => {
  const g = createGameState(makePlayers(4), { starterIndex: 0 });
  g.players[0].hand = [
    { uid: 'd1', spellId: 1, drawnTurn: 0 },
    { uid: 'd2', spellId: 8, drawnTurn: 0 }
  ];
  const r = handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 1 });
  assert.strictEqual(r.ok, true);
  const roll = g.lastEvent.dieRoll;
  assert.ok([1, 2, 3].includes(roll), '巨龙骰子必须为 1-3');
  assert.strictEqual(g.players[0].life, 6);
  for (let i = 1; i < 4; i++) {
    assert.strictEqual(g.players[i].life, 6 - roll);
  }
});

test('#2 黑暗幽灵：所有其他玩家 -1 血，自己 +1 血（上限 6）', () => {
  const g = createGameState(makePlayers(4), { starterIndex: 0 });
  g.players[0].life = 4;
  g.players[0].hand = [
    { uid: 'g1', spellId: 2, drawnTurn: 0 },
    { uid: 'g2', spellId: 2, drawnTurn: 0 },
    { uid: 'g3', spellId: 8, drawnTurn: 0 }
  ];
  assert.strictEqual(handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 2 }).ok, true);
  assert.strictEqual(g.players[0].life, 5);
  assert.strictEqual(g.players[1].life, 5);
  assert.strictEqual(g.players[2].life, 5);
  assert.strictEqual(g.players[3].life, 5);

  // 同号连击（2 >= 2）且验证血量上限不超过 6
  g.players[0].life = 6;
  assert.strictEqual(handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 2 }).ok, true);
  assert.strictEqual(g.players[0].life, 6, '回血不可超过上限 6');
  assert.strictEqual(g.players[1].life, 4);
});

test('#3 甜蜜的梦：掷骰 1-3 回复自身生命，不超过 6 上限', () => {
  const g = createGameState(makePlayers(3), { starterIndex: 0 });
  g.players[0].life = 2;
  g.players[0].hand = [
    { uid: 'sd1', spellId: 3, drawnTurn: 0 },
    { uid: 'sd2', spellId: 3, drawnTurn: 0 },
    { uid: 'sd3', spellId: 8, drawnTurn: 0 }
  ];
  assert.strictEqual(handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 3 }).ok, true);
  const roll = g.lastEvent.dieRoll;
  assert.ok([1, 2, 3].includes(roll));
  assert.strictEqual(g.players[0].life, Math.min(6, 2 + roll));

  // 满血再施放仍保持 6
  g.players[0].life = 6;
  assert.strictEqual(handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 3 }).ok, true);
  assert.strictEqual(g.players[0].life, 6);
});

test('#4 猫头鹰：偷看收藏秘密石且仅本人可见；秘密石耗尽后仍可合法施法消牌', () => {
  const g = createGameState(makePlayers(3), { starterIndex: 0 });
  g.players[0].hand = [
    { uid: 'o1', spellId: 4, drawnTurn: 0 },
    { uid: 'o2', spellId: 4, drawnTurn: 0 },
    { uid: 'o3', spellId: 8, drawnTurn: 0 }
  ];
  g.secretPool = [{ uid: 'sec-last', spellId: 7 }];

  assert.strictEqual(handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 4 }).ok, true);
  assert.strictEqual(g.secretPool.length, 0);
  assert.strictEqual(g.players[0].owlStones.length, 1);
  assert.strictEqual(g.players[0].owlStones[0].spellId, 7);

  const vSelf = buildClientView(g, 'p1');
  const vOther = buildClientView(g, 'p2');
  assert.strictEqual(vSelf.players[0].owlStones[0].spellId, 7);
  assert.strictEqual(vSelf.lastEvent.peekedOwlStone.spellId, 7);
  assert.strictEqual(vOther.players[0].owlStones[0].spellId, undefined);
  assert.strictEqual(vOther.lastEvent.peekedOwlStone, undefined);

  // 秘密石已空，再施放 #4 仍成功消牌但不增加 owlStones
  assert.strictEqual(handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 4 }).ok, true);
  assert.strictEqual(g.players[0].owlStones.length, 1);
  assert.strictEqual(g.lastEvent.owlClaimed, false);
});

test('#5 闪电暴风雨 / #6 暴风雪 / #7 火球术 / #8 魔法药水（4人局与2人局精准目标）', () => {
  // 4 人局：p1(0) 的左家是 p2(1)，对家是 p3(2)，右家是 p4(3)
  const g4 = createGameState(makePlayers(4), { starterIndex: 0 });
  g4.players[0].life = 4;
  g4.players[0].hand = [
    { uid: 's5', spellId: 5, drawnTurn: 0 },
    { uid: 's6', spellId: 6, drawnTurn: 0 },
    { uid: 's7', spellId: 7, drawnTurn: 0 },
    { uid: 's8', spellId: 8, drawnTurn: 0 },
    { uid: 's8b', spellId: 8, drawnTurn: 0 }
  ];

  // #5 闪电打左(p2)和右(p4)，不打对家(p3)
  assert.strictEqual(handleAction(g4, 'p1', { type: 'CAST_SPELL', spellId: 5 }).ok, true);
  assert.deepStrictEqual(g4.players.map((p) => p.life), [4, 5, 6, 5]);

  // #6 暴风雪只打左家(p2)
  assert.strictEqual(handleAction(g4, 'p1', { type: 'CAST_SPELL', spellId: 6 }).ok, true);
  assert.deepStrictEqual(g4.players.map((p) => p.life), [4, 4, 6, 5]);

  // #7 火球只打右家(p4)
  assert.strictEqual(handleAction(g4, 'p1', { type: 'CAST_SPELL', spellId: 7 }).ok, true);
  assert.deepStrictEqual(g4.players.map((p) => p.life), [4, 4, 6, 4]);

  // #8 药水自己 +1 血
  assert.strictEqual(handleAction(g4, 'p1', { type: 'CAST_SPELL', spellId: 8 }).ok, true);
  assert.deepStrictEqual(g4.players.map((p) => p.life), [5, 4, 6, 4]);

  // 2 人局：#5 闪电暴风雨仅对唯一对手造成 1 点伤害（不可扣 2 血）
  const g2 = createGameState(makePlayers(2), { starterIndex: 0 });
  g2.players[0].hand = [
    { uid: 't5', spellId: 5, drawnTurn: 0 },
    { uid: 't8', spellId: 8, drawnTurn: 0 }
  ];
  assert.strictEqual(handleAction(g2, 'p1', { type: 'CAST_SPELL', spellId: 5 }).ok, true);
  assert.strictEqual(g2.players[1].life, 5, '2 人局 #5 闪电只能扣对手 1 血');
});

// 4. 连击 >= k 约束与非法参数防御
test('连击递增 >= k 严格校验、同号连击允许、非整数与非回合操作被拒绝', () => {
  const g = createGameState(makePlayers(3), { starterIndex: 0 });
  g.players[0].hand = [
    { uid: 'c1', spellId: 5, drawnTurn: 0 },
    { uid: 'c2', spellId: 5, drawnTurn: 0 },
    { uid: 'c3', spellId: 4, drawnTurn: 0 },
    { uid: 'c4', spellId: 8, drawnTurn: 0 }
  ];

  assert.strictEqual(handleAction(g, 'p2', { type: 'CAST_SPELL', spellId: 5 }).ok, false, '非回合玩家不可行动');
  assert.strictEqual(handleAction(g, 'p1', { type: 'END_TURN' }).ok, false, '未施法不能直接结束回合');
  assert.strictEqual(handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 0 }).ok, false);
  assert.strictEqual(handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 9 }).ok, false);
  assert.strictEqual(handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 5.5 }).ok, false);
  assert.strictEqual(handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 'abc' }).ok, false);

  assert.strictEqual(handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 5 }).ok, true);
  assert.strictEqual(handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 4 }).ok, false, '不可连击 < lastCastSpell');
  assert.strictEqual(handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 5 }).ok, true, '允许连击 == lastCastSpell');
  assert.strictEqual(handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 8 }).ok, true, '允许连击 > lastCastSpell');
});

// 5. 出包反噬（含 1 号巨龙 1-3 骰反噬）与补牌（牌库不足不重洗）及新抽标记保留
test('出包反噬扣血、1 号巨龙按骰扣 1-3 血、牌库不足不重洗且新抽标记保留至本人下回合', () => {
  const g = createGameState(makePlayers(3), { starterIndex: 0 });
  g.players[0].hand = [
    { uid: 'm1', spellId: 8, drawnTurn: 0 },
    { uid: 'm2', spellId: 8, drawnTurn: 0 }
  ];
  g.drawPile = [{ uid: 'last-in-pile', spellId: 6 }]; // 牌库只剩 1 张

  // 1 号古代巨龙出包反噬：掷骰扣 1-3 血，回合立刻结束，牌库仅抽走 1 张（不重洗）
  const r = handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 1 });
  assert.strictEqual(r.ok, true);
  const roll = g.lastEvent.dieRoll;
  assert.ok([1, 2, 3].includes(roll));
  assert.strictEqual(g.players[0].life, 6 - roll);
  assert.strictEqual(g.drawPile.length, 0);
  assert.strictEqual(g.players[0].hand.length, 3, '牌库不足时抽完为止，本轮不重洗');
  assert.strictEqual(g.currentPlayerIndex, 1);

  // p2 和 p3 各出包 1 次回到 p1 回合时，p1 视图里刚抽的那张牌仍标 isNew=true
  g.players[1].hand = [{ uid: 'p2h', spellId: 8, drawnTurn: 0 }];
  handleAction(g, 'p2', { type: 'CAST_SPELL', spellId: 2 }); // fail
  g.players[2].hand = [{ uid: 'p3h', spellId: 8, drawnTurn: 0 }];
  handleAction(g, 'p3', { type: 'CAST_SPELL', spellId: 2 }); // fail
  assert.strictEqual(g.currentPlayerIndex, 0);

  const viewP1 = buildClientView(g, 'p1');
  const meHand = viewP1.players[0].hand;
  const newCount = meHand.filter((s) => s.isNew).length;
  assert.strictEqual(newCount, 1, '轮回自己回合时应能看到上次新抽的手牌标记');
});

// 6. 清空手牌官方计分：清空者 +3 + 猫头鹰，其他人生命归 0 且无猫头鹰加分
test('清空手牌计分：清空者 +3 + 自身猫头鹰，其余玩家血量归 0 且 0 分（含其猫头鹰）', () => {
  const g = createGameState(makePlayers(3), { starterIndex: 0 });
  g.players[0].hand = [{ uid: 'e1', spellId: 8, drawnTurn: 0 }];
  g.players[0].owlStones = [{ uid: 'ow1', spellId: 3 }, { uid: 'ow2', spellId: 5 }];
  g.players[1].owlStones = [{ uid: 'ow3', spellId: 6 }]; // 即使对手有猫头鹰也不得分

  const r = handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 8 });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(g.phase, 'round_over');
  assert.strictEqual(g.roundSummary.reason, 'empty_hand');
  assert.strictEqual(g.players[0].score, 5, '3 + 2 猫头鹰 = 5 分');
  assert.strictEqual(g.players[1].life, 0);
  assert.strictEqual(g.players[1].score, 0, '清空手牌结算时对手不获猫头鹰分');
  assert.strictEqual(g.players[2].life, 0);
  assert.strictEqual(g.players[2].score, 0);
  assert.strictEqual(g.roundSummary.nextStarterId, 'p1');
});

// 7. 击杀与单发多杀计分：击杀者 +3（多杀不叠加）+ 猫头鹰，存活者 +1 + 猫头鹰，阵亡者 0 分
test('击杀与 AOE 多杀计分：击杀者 +3（不重复叠加），其余存活者 +1，阵亡者无猫头鹰分', () => {
  const g = createGameState(makePlayers(4), { starterIndex: 0 });
  g.players[0].hand = [
    { uid: 'k1', spellId: 2, drawnTurn: 0 },
    { uid: 'k2', spellId: 8, drawnTurn: 0 }
  ];
  g.players[0].owlStones = [{ uid: 'ko0', spellId: 1 }];
  g.players[1].life = 1;
  g.players[1].owlStones = [{ uid: 'ko1', spellId: 3 }]; // 将被击杀 -> 0 分
  g.players[2].life = 1; // 同时被击杀 -> 0 分
  g.players[3].life = 4;
  g.players[3].owlStones = [{ uid: 'ko3', spellId: 5 }, { uid: 'ko4', spellId: 6 }]; // 存活 -> 1 + 2 = 3 分

  assert.strictEqual(handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 2 }).ok, true);
  assert.strictEqual(g.phase, 'round_over');
  assert.strictEqual(g.roundSummary.reason, 'knockout');
  assert.strictEqual(g.players[0].score, 4, '击杀者 +3 + 1 猫头鹰 = 4 分（多杀不给 +6）');
  assert.strictEqual(g.players[1].score, 0, '阵亡者不获基础分也不获猫头鹰分');
  assert.strictEqual(g.players[2].score, 0);
  assert.strictEqual(g.players[3].score, 3, '存活者 +1 + 2 猫头鹰 = 3 分');
  assert.strictEqual(g.roundSummary.nextStarterId, 'p1');
});

// 8. 自爆倒下计分：自爆者 0 分（含猫头鹰），其余存活者各 +1 + 猫头鹰
test('施法自爆计分：自爆者 0 分（含猫头鹰），其余存活者各 +1 + 猫头鹰', () => {
  const g = createGameState(makePlayers(3), { starterIndex: 0 });
  g.players[0].life = 1;
  g.players[0].hand = [{ uid: 'sf1', spellId: 8, drawnTurn: 0 }];
  g.players[0].owlStones = [{ uid: 'sf-ow', spellId: 7 }];
  g.players[1].owlStones = [{ uid: 'p2-ow', spellId: 4 }];

  assert.strictEqual(handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 6 }).ok, true);
  assert.strictEqual(g.phase, 'round_over');
  assert.strictEqual(g.roundSummary.reason, 'self_ko');
  assert.strictEqual(g.players[0].score, 0, '自爆者即使有猫头鹰也得 0 分');
  assert.strictEqual(g.players[1].score, 2, '存活者 p2 得 1 + 1 猫头鹰 = 2 分');
  assert.strictEqual(g.players[2].score, 1, '存活者 p3 得 1 分');
  assert.strictEqual(g.roundSummary.nextStarterId, 'p1');
});

// 9. 终局 8 分获胜与同轮达标平局判定（总分 > 剩余血量 > 共享胜利）
test('终局 8 分判定：总分高者胜 -> 同分血量高者胜 -> 同分同血共享胜利', () => {
  // 9a. 总分高者胜
  {
    const g = createGameState(makePlayers(3), { starterIndex: 0 });
    g.players[0].score = 6; // 击杀 +3 => 9 分
    g.players[1].score = 7; // 存活 +1 => 8 分
    g.players[2].life = 1;
    g.players[0].hand = [
      { uid: 'w1', spellId: 7, drawnTurn: 0 }, // 打右家 p3
      { uid: 'w2', spellId: 8, drawnTurn: 0 }
    ];
    assert.strictEqual(handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 7 }).ok, true);
    assert.strictEqual(g.status, 'finished');
    assert.strictEqual(g.winners.length, 1);
    assert.strictEqual(g.winners[0].id, 'p1', '9 分击败同轮达标的 8 分');
  }

  // 9b. 同分时剩余血量多者胜
  {
    const g = createGameState(makePlayers(3), { starterIndex: 0 });
    g.players[0].score = 5; // 击杀 +3 => 8 分，剩余 3 血
    g.players[0].life = 3;
    g.players[1].score = 7; // 存活 +1 => 8 分，剩余 6 血
    g.players[1].life = 6;
    g.players[2].life = 1;
    g.players[0].hand = [
      { uid: 'w3', spellId: 7, drawnTurn: 0 },
      { uid: 'w4', spellId: 8, drawnTurn: 0 }
    ];
    assert.strictEqual(handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 7 }).ok, true);
    assert.strictEqual(g.status, 'finished');
    assert.strictEqual(g.winners.length, 1);
    assert.strictEqual(g.winners[0].id, 'p2', '同为 8 分时剩余血量多者获胜');
  }

  // 9c. 同分且同剩余血量 -> 共享胜利
  {
    const g = createGameState(makePlayers(3), { starterIndex: 0 });
    g.players[0].score = 5; // 击杀 +3 => 8 分，剩余 5 血
    g.players[0].life = 5;
    g.players[1].score = 7; // 存活 +1 => 8 分，剩余 5 血
    g.players[1].life = 5;
    g.players[2].life = 1;
    g.players[0].hand = [
      { uid: 'w5', spellId: 7, drawnTurn: 0 },
      { uid: 'w6', spellId: 8, drawnTurn: 0 }
    ];
    assert.strictEqual(handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 7 }).ok, true);
    assert.strictEqual(g.status, 'finished');
    assert.strictEqual(g.winners.length, 2, '同分同血量应共享胜利');
  }
});

console.log(`✅ 全部 ${passed} 项《出包魔法师》官方规则测试通过！`);
