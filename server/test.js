/**
 * 《出包魔法师》规则引擎自动化回归测试
 */
const assert = require('assert');
const { SPELLS, MAX_LIFE, WIN_SCORE, INITIAL_REVEAL_BY_PLAYERS } = require('./data');
const { createGameState, handleAction, buildClientView, decideBotAction } = require('./engine');

function makePlayers(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: `p${i + 1}`,
    name: `法师${i + 1}`,
    isBot: true,
    avatarColor: '#f59e0b'
  }));
}

// 1. 验证牌库总数 = 36，各人数开局设置精准无误
const totalSpells = SPELLS.reduce((s, sp) => s + sp.count, 0);
assert.strictEqual(totalSpells, 36, '总咒语石必须为 36 块');

for (const n of [2, 3, 4, 5]) {
  const g = createGameState(makePlayers(n), { starterIndex: 0 });
  const boardTotal = Object.values(g.boardSlots).reduce((s, arr) => s + arr.length, 0);
  assert.strictEqual(boardTotal, INITIAL_REVEAL_BY_PLAYERS[n], `${n}人局初始明置数量不对`);
  assert.strictEqual(g.secretPool.length, 4, '秘密石必须为 4 块');
  const handTotal = g.players.reduce((s, p) => s + p.hand.length, 0);
  assert.strictEqual(handTotal, n * 5, '每人必须发 5 张');
  assert.strictEqual(boardTotal + g.secretPool.length + handTotal + g.drawPile.length, 36, '总石数守恒');
  for (const p of g.players) {
    assert.strictEqual(p.life, MAX_LIFE);
  }
}

// 2. 验证隐藏信息严格隔离：自己看不到自己的牌，看得到别人；看不到别人的猫头鹰秘密石
{
  const g = createGameState(makePlayers(3), { starterIndex: 0 });
  g.players[0].hand = [
    { uid: 'u1', spellId: 4, drawnTurn: 0 },
    { uid: 'u2', spellId: 8, drawnTurn: 0 }
  ];
  const v0 = buildClientView(g, 'p1');
  const meInV0 = v0.players.find((p) => p.id === 'p1');
  const p2InV0 = v0.players.find((p) => p.id === 'p2');
  assert.strictEqual(meInV0.hand.every((s) => s.hidden && s.spellId === undefined), true, '玩家不能看到自己手牌');
  assert.strictEqual(p2InV0.hand.every((s) => !s.hidden && typeof s.spellId === 'number'), true, '玩家能看到他人手牌');

  // 施放猫头鹰
  const r = handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 4 });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(g.players[0].owlStones.length, 1);
  assert.strictEqual(g.secretPool.length, 3);

  const v0After = buildClientView(g, 'p1');
  const v1After = buildClientView(g, 'p2');
  assert.strictEqual(typeof v0After.players[0].owlStones[0].spellId, 'number', '本人能看到自己的猫头鹰秘密石');
  assert.strictEqual(v1After.players[0].owlStones[0].spellId, undefined, '他人不能看到你的猫头鹰秘密石');
  assert.strictEqual(v1After.lastEvent.peekedOwlStone, undefined, '事件流不泄露他人秘密石');
}

// 3. 验证连击递增约束与不能 0 次施法直接跳过
{
  const g = createGameState(makePlayers(3), { starterIndex: 0 });
  g.players[0].hand = [
    { uid: 'a1', spellId: 5, drawnTurn: 0 },
    { uid: 'a2', spellId: 3, drawnTurn: 0 },
    { uid: 'a3', spellId: 6, drawnTurn: 0 }
  ];
  // 0 次施法不能结束回合
  assert.strictEqual(handleAction(g, 'p1', { type: 'END_TURN' }).ok, false);
  // 施放 5 号闪电暴风雨（左右邻居扣 1 血）
  assert.strictEqual(handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 5 }).ok, true);
  assert.strictEqual(g.players[1].life, 5, '左家 p2 应扣 1 血');
  assert.strictEqual(g.players[2].life, 5, '右家 p3 应扣 1 血');
  // 试图再放 3 号应被拒绝（必须 >= 5）
  assert.strictEqual(handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 3 }).ok, false);
  // 放 6 号暴风雪（仅左家 p2 扣 1 血）
  assert.strictEqual(handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 6 }).ok, true);
  assert.strictEqual(g.players[1].life, 4, '左家 p2 应再扣 1 血');
  assert.strictEqual(g.players[2].life, 5, '右家 p3 不受暴风雪影响');
  // 见好就收结束回合并补牌至 5
  assert.strictEqual(handleAction(g, 'p1', { type: 'END_TURN' }).ok, true);
  assert.strictEqual(g.players[0].hand.length, 5, '回合结束应补满 5 张');
  assert.strictEqual(g.currentPlayerIndex, 1, '应轮到左家 p2');
}

// 4. 验证 2 人局闪电暴风雨只扣对手 1 血，7 号火球扣右家，6 号暴风雪扣左家
{
  const g = createGameState(makePlayers(2), { starterIndex: 0 });
  g.players[0].hand = [
    { uid: 'b1', spellId: 5, drawnTurn: 0 },
    { uid: 'b2', spellId: 7, drawnTurn: 0 }
  ];
  assert.strictEqual(handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 5 }).ok, true);
  assert.strictEqual(g.players[1].life, 5, '2人局闪电暴风雨仅对唯一对手造成 1 点伤害');
  assert.strictEqual(handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 7 }).ok, true);
  // 此时 p1 清空手牌！应触发 empty_hand，p2 生命归 0，p1 +3 分
  assert.strictEqual(g.phase, 'round_over');
  assert.strictEqual(g.players[1].life, 0, '清空手牌后其他人生命立即归 0');
  assert.strictEqual(g.players[0].score, 3, '清空手牌者应得 3 分');
  assert.strictEqual(g.players[1].score, 0, '其他人应得 0 分');
}

// 5. 验证 1 号古代巨龙失败反噬（1-3 血）与自爆计分
{
  const g = createGameState(makePlayers(3), { starterIndex: 0 });
  g.players[0].life = 1;
  g.players[0].hand = [{ uid: 'c1', spellId: 8, drawnTurn: 0 }];
  g.players[1].owlStones = [{ uid: 'o1', spellId: 2 }];
  assert.strictEqual(handleAction(g, 'p1', { type: 'CAST_SPELL', spellId: 1 }).ok, true);
  assert.strictEqual(g.players[0].life, 0, '1 号反噬致死');
  assert.strictEqual(g.phase, 'round_over');
  assert.strictEqual(g.players[0].score, 0, '自爆者 0 分');
  assert.strictEqual(g.players[1].score, 2, '存活者 p2 得 1 分 + 1 猫头鹰分 = 2 分');
  assert.strictEqual(g.players[2].score, 1, '存活者 p3 得 1 分');
  assert.strictEqual(g.roundSummary.nextStarterId, 'p1', '导致本轮结束的玩家下一轮先手');
}

// 6. 完整跑完 2~5 人全 AI 模拟对局，确保 100% 正常完赛到 >= 8 分不卡死
for (const n of [2, 3, 4, 5]) {
  const g = createGameState(makePlayers(n));
  let steps = 0;
  while (g.status !== 'finished' && steps < 3000) {
    steps++;
    if (g.phase === 'round_over') {
      const r = handleAction(g, g.players[0].id, { type: 'NEXT_ROUND' });
      assert.strictEqual(r.ok, true);
      continue;
    }
    const active = g.players[g.currentPlayerIndex];
    const act = decideBotAction(g);
    assert.ok(act, 'AI 必须返回合法动作');
    const r = handleAction(g, active.id, act);
    assert.strictEqual(r.ok, true, `AI 动作合法性失败: ${JSON.stringify(act)} -> ${r.error}`);
  }
  assert.strictEqual(g.status, 'finished', `${n}人 AI 模拟必须在 3000 步内正常终局`);
  assert.ok(g.winners.length >= 1 && g.winners[0].score >= WIN_SCORE, `${n}人局必须产生 >= 8 分胜者`);
}

console.log('✅ 所有《出包魔法师》核心规则与 AI 模拟测试通过！');
