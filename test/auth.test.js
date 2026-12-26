const assert = require('assert');
const http = require('http');
const { WebSocket } = require('ws');
const { createServer, extractProxyAuth, DEFAULT_HOST, DEFAULT_PORT } = require('../server/index');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function connectWs(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers });
    const inbox = [];
    ws.on('message', (raw) => {
      inbox.push(JSON.parse(raw.toString('utf8')));
    });
    ws.on('open', () => resolve({ ws, inbox }));
    ws.on('error', reject);
  });
}

function startMockCollector() {
  const reports = [];
  const server = http.createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/api/internal/match-result') {
      let body = '';
      req.on('data', (chunk) => { body += chunk; });
      req.on('end', () => {
        try {
          reports.push(JSON.parse(body));
        } catch {}
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        reports,
        url: `http://127.0.0.1:${addr.port}/api/internal/match-result`,
        close: () => new Promise((r) => server.close(() => r()))
      });
    });
  });
}

async function run() {
  console.log('=== 1. 校验默认配置与 OpenPlayYard 代理鉴权头解析 ===');
  assert.strictEqual(DEFAULT_HOST, '127.0.0.1');
  assert.strictEqual(DEFAULT_PORT, 3011);

  const nick1 = '南宫小瑞_OpenPlayYard_出包魔法师';
  const authHeaders1 = {
    'X-OPY-User-Id': '42',
    'X-OPY-Username': 'ngr',
    'X-OPY-Nickname': encodeURIComponent(nick1),
    'X-OPY-Role': 'admin'
  };
  const authHeaders2 = {
    'X-OPY-User-Id': '88',
    'X-OPY-Username': 'merlin',
    'X-OPY-Nickname': encodeURIComponent('梅林大法师'),
    'X-OPY-Role': 'player'
  };

  const parsed1 = extractProxyAuth({
    headers: {
      'x-opy-user-id': '42',
      'x-opy-username': 'ngr',
      'x-opy-nickname': encodeURIComponent(nick1),
      'x-opy-role': 'admin'
    }
  });
  assert.ok(parsed1);
  assert.strictEqual(parsed1.provider, 'openplayyard');
  assert.strictEqual(parsed1.userId, '42');
  assert.strictEqual(parsed1.username, 'ngr');
  assert.strictEqual(parsed1.nickname, nick1);
  assert.strictEqual(parsed1.role, 'admin');
  assert.strictEqual(parsed1.clientId.length, 32);

  const parsed2 = extractProxyAuth({
    headers: {
      'x-opy-user-id': '88',
      'x-opy-username': 'merlin',
      'x-opy-nickname': encodeURIComponent('梅林大法师'),
      'x-opy-role': 'player'
    }
  });
  assert.ok(parsed2);
  assert.notStrictEqual(parsed1.clientId, parsed2.clientId);

  console.log('=== 2. 校验 /api/health、/api/me、WS WELCOME 与跨设备重连 ===');
  const collector = await startMockCollector();
  const prevOpyUrl = process.env.OPY_INTERNAL_URL;
  const prevDisable = process.env.OPY_DISABLE_REPORT;
  process.env.OPY_INTERNAL_URL = collector.url;
  delete process.env.OPY_DISABLE_REPORT;

  const srv = createServer({
    trustProxyAuth: true,
    heartbeatIntervalMs: 0,
    roomManagerOptions: { cleanupIntervalMs: 600000, botThinkMs: 15 }
  });

  try {
    const addr = await srv.start(0, '127.0.0.1');
    const baseUrl = `http://127.0.0.1:${addr.port}`;
    const wsUrl = `ws://127.0.0.1:${addr.port}/ws`;

    // /api/health
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.strictEqual(healthRes.status, 200);
    assert.strictEqual(healthRes.headers.get('cache-control'), 'no-store');
    const healthJson = await healthRes.json();
    assert.strictEqual(healthJson.ok, true);
    assert.strictEqual(healthJson.trustProxyAuth, true);

    // /api/me authenticated & unauthenticated
    const meAnon = await fetch(`${baseUrl}/api/me`);
    assert.strictEqual(meAnon.headers.get('cache-control'), 'no-store');
    assert.deepStrictEqual(await meAnon.json(), { ok: true, authenticated: false, user: null });

    const meRes = await fetch(`${baseUrl}/api/me`, { headers: authHeaders1 });
    assert.strictEqual(meRes.status, 200);
    assert.strictEqual(meRes.headers.get('cache-control'), 'no-store');
    assert.deepStrictEqual(await meRes.json(), {
      ok: true,
      authenticated: true,
      provider: 'openplayyard',
      user: {
        id: '42',
        username: 'ngr',
        nickname: nick1,
        role: 'admin',
        clientId: parsed1.clientId
      }
    });

    // WS ignores client-supplied clientId & nickname, sends WELCOME before LOBBY_LIST
    const c1 = await connectWs(wsUrl, authHeaders1);
    c1.ws.send(JSON.stringify({ type: 'HELLO', clientId: 'forged-client-1' }));
    await sleep(40);

    assert.strictEqual(c1.inbox[0].type, 'WELCOME');
    assert.strictEqual(c1.inbox[0].clientId, parsed1.clientId);
    assert.strictEqual(c1.inbox[0].authProvider, 'openplayyard');
    assert.strictEqual(c1.inbox[0].username, 'ngr');
    assert.strictEqual(c1.inbox[0].nickname, nick1);
    assert.strictEqual(c1.inbox[0].role, 'admin');
    assert.strictEqual(c1.inbox[1].type, 'LOBBY_LIST');

    c1.ws.send(JSON.stringify({ type: 'CREATE_ROOM', name: '伪造昵称' }));
    await sleep(40);
    const roomMsg = c1.inbox.find((m) => m.type === 'ROOM_STATE');
    assert.ok(roomMsg, 'Expected ROOM_STATE after CREATE_ROOM');
    assert.strictEqual(roomMsg.room.hostId, parsed1.clientId);
    assert.strictEqual(roomMsg.room.players[0].name, nick1);
    assert.strictEqual(roomMsg.room.players[0].opyUsername, 'ngr');
    assert.strictEqual('userId' in roomMsg.room.players[0], false, 'Private userId must not leak in room broadcasts');
    const roomCode = roomMsg.room.code;

    // Cross-device reconnect with same OpenPlayYard account reclaims seat
    const c1b = await connectWs(wsUrl, authHeaders1);
    c1b.ws.send(JSON.stringify({ type: 'HELLO', clientId: 'forged-device-2' }));
    await sleep(50);

    assert.strictEqual(c1b.inbox[0].type, 'WELCOME');
    assert.strictEqual(c1b.inbox[0].clientId, parsed1.clientId);
    const rejoinedMsg = c1b.inbox.find((m) => m.type === 'ROOM_STATE');
    assert.ok(rejoinedMsg, 'Second device with same OPY user should receive ROOM_STATE');
    assert.strictEqual(rejoinedMsg.room.code, roomCode);
    assert.ok(c1.inbox.some((m) => m.type === 'REPLACED'), 'Old socket should receive REPLACED');

    console.log('=== 3. 校验纯真人对局 opyUsername 暴露（不泄露 userId）与 OPY 胜率上报 ===');
    const c2 = await connectWs(wsUrl, authHeaders2);
    c2.ws.send(JSON.stringify({ type: 'HELLO', clientId: 'forged-client-2' }));
    await sleep(40);
    c2.ws.send(JSON.stringify({ type: 'JOIN_ROOM', name: '伪造二号', code: roomCode }));
    await sleep(40);

    const joinState = c2.inbox.filter((m) => m.type === 'ROOM_STATE').pop();
    assert.strictEqual(joinState.room.players.length, 2);
    assert.strictEqual(joinState.room.players[1].name, '梅林大法师');
    assert.strictEqual(joinState.room.players[1].opyUsername, 'merlin');
    assert.strictEqual('userId' in joinState.room.players[1], false);

    c1b.ws.send(JSON.stringify({ type: 'START_GAME' }));
    await sleep(40);

    // Manipulate active room game state so one legal CAST_SPELL finishes the pure-human match
    const room = srv.roomManager.rooms.get(roomCode);
    assert.ok(room && room.game);
    assert.strictEqual(room.aiParticipated, false);

    const p1Game = room.game.players.find((p) => p.id === parsed1.clientId);
    const p2Game = room.game.players.find((p) => p.id === parsed2.clientId);
    room.game.currentPlayerIndex = room.game.players.indexOf(p1Game);
    p1Game.score = 6;
    p1Game.hand = [{ uid: 'win-stone', spellId: 8, drawnTurn: 0 }];
    p2Game.score = 2;

    c1b.ws.send(JSON.stringify({ type: 'GAME_ACTION', action: { type: 'CAST_SPELL', spellId: 8 } }));
    await sleep(80);

    const endState = c1b.inbox.filter((m) => m.type === 'ROOM_STATE').pop();
    assert.strictEqual(endState.room.status, 'finished');
    assert.strictEqual(endState.game.status, 'finished');
    // Verify opyUsername exposed on game.players, winners, and roundSummary.scoreChanges, never userId
    for (const gp of endState.game.players) {
      assert.ok(gp.opyUsername === 'ngr' || gp.opyUsername === 'merlin');
      assert.strictEqual('userId' in gp, false);
    }
    assert.strictEqual(endState.game.winners.length, 1);
    assert.strictEqual(endState.game.winners[0].opyUsername, 'ngr');
    assert.strictEqual('userId' in endState.game.winners[0], false);
    for (const sc of endState.game.roundSummary.scoreChanges) {
      assert.ok(sc.opyUsername === 'ngr' || sc.opyUsername === 'merlin');
      assert.strictEqual('userId' in sc, false);
    }

    // Verify OpenPlayYard match report sent for pure-human match
    assert.strictEqual(collector.reports.length, 1, 'Pure-human match must report to OpenPlayYard');
    const rep = collector.reports[0];
    assert.strictEqual(rep.game_slug, 'abraca');
    assert.strictEqual(rep.has_ai, false);
    assert.ok(rep.match_id.startsWith(`abraca:${roomCode}:`));
    assert.strictEqual(rep.players.length, 2);
    const repP1 = rep.players.find((p) => p.user_id === '42');
    const repP2 = rep.players.find((p) => p.user_id === '88');
    assert.ok(repP1 && repP1.is_winner === true && repP1.score === 9 && repP1.is_bot === false);
    assert.ok(repP2 && repP2.is_winner === false && repP2.score === 2 && repP2.is_bot === false);

    console.log('=== 4. 校验人机对局绝不上报 OPY 胜率且 Bot opyUsername 为空 ===');
    c1b.ws.send(JSON.stringify({ type: 'QUICK_PRACTICE', name: '伪造人机昵称', botCount: 1 }));
    await sleep(50);

    const practiceState = c1b.inbox.filter((m) => m.type === 'ROOM_STATE').pop();
    const practiceRoom = srv.roomManager.rooms.get(practiceState.room.code);
    assert.ok(practiceRoom && practiceRoom.aiParticipated === true);
    const botInView = practiceState.game.players.find((p) => p.isBot);
    const humanInView = practiceState.game.players.find((p) => !p.isBot);
    assert.strictEqual(botInView.opyUsername, '', 'Bot must have empty opyUsername');
    assert.strictEqual(humanInView.name, nick1, 'Quick practice must enforce OPY nickname');
    assert.strictEqual(humanInView.opyUsername, 'ngr');

    // Finish the AI match
    const hp = practiceRoom.game.players.find((p) => !p.isBot);
    practiceRoom.game.currentPlayerIndex = practiceRoom.game.players.indexOf(hp);
    hp.score = 7;
    hp.hand = [{ uid: 'ai-win-stone', spellId: 8, drawnTurn: 0 }];
    c1b.ws.send(JSON.stringify({ type: 'GAME_ACTION', action: { type: 'CAST_SPELL', spellId: 8 } }));
    await sleep(80);

    assert.strictEqual(practiceRoom.status, 'finished');
    assert.strictEqual(collector.reports.length, 1, 'AI match must NOT report to OpenPlayYard');

    console.log('=== 5. 校验 >=2 名真人开局后中途 AI 接管仍按原真人账号上报 OPY 胜率 ===');
    c1b.ws.send(JSON.stringify({ type: 'CREATE_ROOM', name: 'ignored' }));
    await sleep(40);
    const r5Code = c1b.inbox.filter((m) => m.type === 'ROOM_STATE').pop().room.code;
    c2.ws.send(JSON.stringify({ type: 'JOIN_ROOM', name: 'ignored', code: r5Code }));
    await sleep(40);
    c1b.ws.send(JSON.stringify({ type: 'START_GAME' }));
    await sleep(40);

    const r5 = srv.roomManager.rooms.get(r5Code);
    assert.strictEqual(r5.aiParticipated, false);
    // Player 2 leaves mid-game -> AI takeover marks aiParticipated = true
    c2.ws.send(JSON.stringify({ type: 'LEAVE_ROOM' }));
    await sleep(40);
    assert.strictEqual(r5.aiParticipated, true, 'Mid-game leave/AI takeover must set aiParticipated');

    const r5p1 = r5.game.players.find((p) => p.id === parsed1.clientId);
    r5.game.currentPlayerIndex = r5.game.players.indexOf(r5p1);
    r5p1.score = 7;
    r5p1.hand = [{ uid: 'takeover-win', spellId: 8, drawnTurn: 0 }];
    c1b.ws.send(JSON.stringify({ type: 'GAME_ACTION', action: { type: 'CAST_SPELL', spellId: 8 } }));
    await sleep(80);
    assert.strictEqual(r5.status, 'finished');
    assert.strictEqual(collector.reports.length, 2, 'Match with >=2 humans and mid-game AI takeover MUST report to OpenPlayYard');
    assert.strictEqual(collector.reports[1].has_ai, true);
    assert.strictEqual(collector.reports[1].players.length, 2);

    c1b.ws.close();
    c2.ws.close();
    await sleep(20);
  } finally {
    await srv.close();
    await collector.close();
    if (prevOpyUrl === undefined) delete process.env.OPY_INTERNAL_URL;
    else process.env.OPY_INTERNAL_URL = prevOpyUrl;
    if (prevDisable === undefined) delete process.env.OPY_DISABLE_REPORT;
    else process.env.OPY_DISABLE_REPORT = prevDisable;
  }

  console.log('🎉 ALL ABRACA OPENPLAYYARD AUTH & MATCH-REPORT TESTS PASSED!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
