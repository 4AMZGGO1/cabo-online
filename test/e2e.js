'use strict';
/** 端到端协议测试：3 个真实 socket 客户端打完一整轮 */
const { io } = require('socket.io-client');
const assert = require('node:assert');

const URL = process.env.URL || 'http://localhost:3100';

const connect = () =>
  new Promise((resolve, reject) => {
    const s = io(URL, { transports: ['websocket'], forceNew: true });
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
    setTimeout(() => reject(new Error('connect timeout')), 5000);
  });

const emitAck = (s, ev, payload) =>
  new Promise((resolve) => s.emit(ev, payload, (res) => resolve(res)));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function makeClient(sock, name) {
  const c = { sock, name, state: null, reveals: [], toasts: [], chat: [] };
  sock.on('state', (st) => (c.state = st));
  sock.on('reveal', (r) => c.reveals.push(r));
  sock.on('toast', (t) => c.toasts.push(t));
  sock.on('chat', (m) => c.chat.push(m));
  return c;
}

(async () => {
  const socks = await Promise.all([connect(), connect(), connect()]);
  const clients = socks.map((s, i) => makeClient(s, 'P' + (i + 1)));

  // 1) 建房 + 加入
  const first = await emitAck(socks[0], 'join', { code: null, name: 'P1' });
  assert.ok(first.ok, 'create room failed');
  const code = first.code;
  console.log('房间号:', code);

  for (let i = 1; i < 3; i++) {
    const r = await emitAck(socks[i], 'join', { code, name: 'P' + (i + 1) });
    assert.ok(r.ok, 'join failed: ' + (r && r.error));
  }
  await sleep(200);
  assert.strictEqual(clients[0].chat.length > 0, true, '有系统消息');

  // 2) 非房主开始应被拒绝
  socks[1].emit('start');
  await sleep(150);
  assert.ok(clients[1].toasts.some((t) => /房主/.test(t.text)), '非房主不能开始');

  // 3) 房主开始
  socks[0].emit('start');
  await sleep(250);
  assert.ok(clients[0].state, '收到 state');
  assert.strictEqual(clients[0].state.phase, 'peek');
  assert.strictEqual(clients[0].state.players.length, 3);

  // 4) 视角隔离：任何人看不到任何暗牌
  for (const c of clients) {
    c.state.players.forEach((p) => p.cards.forEach((card) => assert.strictEqual(card.v, null)));
  }

  // 5) 依次查看两张
  for (const c of clients) {
    const st = c.state;
    assert.strictEqual(st.hasPeeked, false);
    c.sock.emit('peek', { indices: [0, 1] });
    await sleep(120);
    assert.strictEqual(c.reveals.length, 1, c.name + ' 应收到 private reveal');
    assert.strictEqual(c.reveals[0].cards.length, 2);
  }
  await sleep(150);
  assert.strictEqual(clients[0].state.phase, 'play');

  // 6) 只有当前玩家能行动
  const turnId = clients[0].state.turnPlayerId;
  const turnClient = clients.find((c) => c.state.youId === turnId);
  const other = clients.find((c) => c !== turnClient);
  assert.ok(turnClient, '找到当前玩家');

  other.sock.emit('draw');
  await sleep(120);
  assert.ok(other.toasts.some((t) => /还没轮到你/.test(t.text)), '越位抽牌被拒');

  // 7) 当前玩家抽牌并直接弃掉
  turnClient.sock.emit('draw');
  await sleep(150);
  assert.ok(turnClient.state.pending, '拿到抽到的牌');
  assert.strictEqual(other.state.pending, null, '别人看不到你的牌');
  const pendingVal = turnClient.state.pending.v;
  assert.ok(pendingVal >= 0);

  turnClient.sock.emit('discardDrawn');
  await sleep(150);
  assert.strictEqual(turnClient.state.pending, null);
  assert.strictEqual(turnClient.state.discardTop.v, pendingVal, '弃牌堆顶变化');

  // 8) 拿弃牌堆 1 换 1
  const t2 = clients.find((c) => c.state.youId === clients[0].state.turnPlayerId);
  const before = t2.state.players.find((p) => p.isMe).cards.length;
  t2.sock.emit('takeDiscard', { indices: [0] });
  await sleep(160);
  const after = t2.state.players.find((p) => p.isMe).cards.length;
  assert.strictEqual(after, before, '1 换 1 手牌数不变');

  // 9) 聊天
  socks[0].emit('chat', { text: '大家好 👋' });
  await sleep(120);
  assert.ok(clients[2].chat.some((m) => m.text === '大家好 👋'));

  // 10) 喊 CABO → 其他人各行动一次 → 亮牌
  const t3 = clients.find((c) => c.state.youId === clients[0].state.turnPlayerId);
  t3.sock.emit('callCabo');
  await sleep(160);
  assert.ok(clients[0].state.caboId, 'CABO 已记录');
  assert.notStrictEqual(clients[0].state.turnPlayerId, clients[0].state.caboId, 'CABO 后轮到别人');

  let guard = 0;
  while (clients[0].state.phase === 'play' && guard++ < 10) {
    const tc = clients.find((c) => c.state.youId === clients[0].state.turnPlayerId);
    if (tc.state.deckCount > 0) tc.sock.emit('draw');
    else tc.sock.emit('takeDiscard', { indices: [0] });
    await sleep(140);
    if (tc.state.pending) {
      tc.sock.emit('discardDrawn');
      await sleep(140);
    }
  }

  assert.ok(['roundOver', 'gameOver'].includes(clients[0].state.phase), '进入结算');
  const res = clients[0].state.lastResult;
  assert.ok(res && res.players.length === 3);
  console.log('结算:', JSON.stringify(res.players.map((p) => ({ n: p.name, sum: p.sum, d: p.delta, t: p.total }))));
  console.log('CABO 成功:', res.caboSuccess);

  // 11) 亮牌后所有人可见
  clients[0].state.players.forEach((p) => p.cards.forEach((c) => assert.notStrictEqual(c.v, null)));

  // 12) 下一轮
  socks[0].emit('nextRound');
  await sleep(200);
  assert.strictEqual(clients[1].state.phase, 'peek');
  assert.strictEqual(clients[1].state.round, 2);

  // 13) 断线重连
  const savedId = clients[1].state.youId;
  socks[1].disconnect();
  await sleep(200);
  const s2 = await connect();
  const r2 = await emitAck(s2, 'join', { code, name: 'P2', memberId: savedId });
  assert.ok(r2.ok, '重连成功');
  assert.strictEqual(r2.memberId, savedId, '恢复同一身份');
  assert.ok(r2.state, '重连 ack 携带 state');
  assert.strictEqual(r2.state.youId, savedId);
  await sleep(200);

  // 14) 语音信令中继
  const sig = new Promise((res2) => {
    socks[0].once('voice:signal', res2);
    setTimeout(() => res2(null), 800);
  });
  s2.emit('voice:join');
  await sleep(200);
  s2.emit('voice:signal', { to: clients[0].state.youId, data: { sdp: { type: 'offer', sdp: 'test' } } });
  const got = await sig;
  assert.ok(got && got.data && got.data.sdp.type === 'offer', '信令中继正常');

  console.log('\n✅ 全部端到端用例通过');
  [...socks, s2].forEach((s) => s.disconnect());
  process.exit(0);
})().catch((e) => {
  console.error('❌ E2E 失败:', e);
  process.exit(1);
});
