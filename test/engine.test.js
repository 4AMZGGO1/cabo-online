'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { CaboGame, RANKS } = require('../server/engine');

const card = (v, id) => ({ id: id || 'k' + Math.random(), v, up: false });

function newGame(n = 3, seed = 42) {
  const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i }));
  const g = new CaboGame({ roomCode: 'TEST', players, seed });
  g.startRound();
  for (const p of players) g.peek(p.id, [0, 1]);
  return g;
}

test('牌组构成：0 两张 + 1~13 各四张 = 54 张', () => {
  assert.strictEqual(RANKS.length, 54);
  assert.strictEqual(RANKS.filter((v) => v === 0).length, 2);
  for (let v = 1; v <= 13; v++) assert.strictEqual(RANKS.filter((x) => x === v).length, 4, `rank ${v}`);
});

test('发牌：每人 4 张，弃牌堆 1 张明牌，摸牌堆 54-4n-1', () => {
  const g = newGame(4);
  g.players.forEach((p) => assert.strictEqual(p.cards.length, 4));
  assert.strictEqual(g.discard.length, 1);
  assert.strictEqual(g.discard[0].up, true);
  assert.strictEqual(g.deck.length, 54 - 16 - 1);
  assert.strictEqual(g.phase, 'play');
});

test('查看阶段：必须选 2 张不同位置，全员查看后进入行动', () => {
  const players = [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
  ];
  const g = new CaboGame({ roomCode: 'X', players, seed: 7 });
  g.startRound();
  assert.strictEqual(g.phase, 'peek');
  assert.ok(!g.peek('a', [0]).ok);
  assert.ok(!g.peek('a', [0, 0]).ok);
  assert.ok(g.peek('a', [0, 1]).ok);
  assert.ok(!g.peek('a', [2, 3]).ok, '不能查看两次');
  assert.strictEqual(g.phase, 'peek');
  assert.ok(g.peek('b', [3, 2]).ok);
  assert.strictEqual(g.phase, 'play');
});

test('回合：抽牌 → 直接弃掉，轮到下一位', () => {
  const g = newGame(3);
  const first = g.turnPlayer().id;
  assert.ok(!g.draw('p' + ((g.turn + 1) % 3)).ok, '不能抢行动');
  const r = g.draw(first);
  assert.ok(r.ok);
  assert.strictEqual(g.pending.playerId, first);
  assert.ok(!g.draw(first).ok, '不能连续抽牌');
  assert.ok(g.discardDrawn(first).ok);
  assert.notStrictEqual(g.turnPlayer().id, first);
});

test('回合：抽牌 → 替换手牌，旧牌进弃牌堆', () => {
  const g = newGame(2);
  const p = g.turnPlayer();
  g.draw(p.id);
  const newVal = g.pending.card.v;
  const oldVal = p.cards[2].v;
  assert.ok(g.replaceDrawn(p.id, 2).ok);
  assert.strictEqual(p.cards[2].v, newVal);
  assert.strictEqual(p.cards[2].up, false);
  const top = g.discard[g.discard.length - 1];
  assert.strictEqual(top.v, oldVal);
  assert.strictEqual(top.up, true);
});

test('技能：7/8 偷看自己，9/10 间谍，11/12 交换', () => {
  // 偷看
  let g = newGame(3);
  let p = g.turnPlayer();
  g.deck.push(card(7, 'peek7'));
  g.draw(p.id);
  let r = g.useSkill(p.id, { cardIndex: 1 });
  assert.ok(r.ok);
  assert.strictEqual(r.reveals[0].cards[0].v, p.cards[1].v);
  assert.strictEqual(g.discard[g.discard.length - 1].v, 7);

  // 间谍
  g = newGame(3);
  p = g.turnPlayer();
  const opp = g.players.find((x) => x.id !== p.id);
  g.deck.push(card(9, 'spy9'));
  g.draw(p.id);
  r = g.useSkill(p.id, { targetPlayerId: opp.id, cardIndex: 0 });
  assert.ok(r.ok);
  assert.strictEqual(r.reveals[0].cards[0].v, opp.cards[0].v);
  assert.strictEqual(r.reveals[0].ownerId, opp.id);

  // 交换
  g = newGame(2);
  p = g.turnPlayer();
  const o = g.players.find((x) => x.id !== p.id);
  p.cards = [card(2, 'a1'), card(3, 'a2'), card(4, 'a3'), card(5, 'a4')];
  o.cards = [card(10, 'b1'), card(11, 'b2'), card(12, 'b3'), card(13, 'b4')];
  g.deck.push(card(11, 'swap11'));
  g.draw(p.id);
  r = g.useSkill(p.id, { targetPlayerId: o.id, myCardIndex: 0, targetCardIndex: 0 });
  assert.ok(r.ok);
  assert.strictEqual(p.cards[0].v, 10);
  assert.strictEqual(o.cards[0].v, 2);
});

test('拿弃牌堆：1 换 1', () => {
  const g = newGame(2);
  const p = g.turnPlayer();
  p.cards = [card(1, 'a'), card(2, 'b'), card(3, 'c'), card(4, 'd')];
  g.discard = [card(13, 'top')];
  assert.ok(g.takeDiscard(p.id, [1]).ok);
  assert.strictEqual(p.cards[1].v, 13);
  assert.strictEqual(g.discard[g.discard.length - 1].v, 2);
  assert.strictEqual(g.discard.length, 1);
});

test('拿弃牌堆：1 换多削牌成功（数字相同）', () => {
  const g = newGame(2);
  const p = g.turnPlayer();
  p.cards = [card(5, 'a'), card(5, 'b'), card(5, 'c'), card(2, 'd')];
  g.discard = [card(9, 'top')];
  const r = g.takeDiscard(p.id, [0, 1, 2]);
  assert.ok(r.ok);
  assert.strictEqual(r.success, true);
  assert.strictEqual(p.cards.length, 2);
  assert.deepStrictEqual(
    p.cards.map((c) => c.v),
    [9, 2]
  );
  assert.strictEqual(g.discard.length, 3);
});

test('拿弃牌堆：换错惩罚（原牌明置 + 顶牌变额外手牌）', () => {
  const g = newGame(2);
  const p = g.turnPlayer();
  p.cards = [card(5, 'a'), card(7, 'b'), card(3, 'c'), card(2, 'd')];
  g.discard = [card(9, 'top')];
  const r = g.takeDiscard(p.id, [0, 1]);
  assert.ok(r.ok);
  assert.strictEqual(r.success, false);
  assert.strictEqual(p.cards.length, 5, '顶牌成为额外手牌');
  assert.strictEqual(p.cards[0].up, true, '换错的牌保持明置');
  assert.strictEqual(p.cards[1].up, true);
  const view = g.viewFor(p.id).players.find((x) => x.id === p.id);
  assert.strictEqual(view.cards[0].v, 5, '明置后对手也能看到');
});

test('拿弃牌堆：换错且试图换 3 张 → 再盲抽 1 张', () => {
  const g = newGame(2);
  const p = g.turnPlayer();
  p.cards = [card(5, 'a'), card(7, 'b'), card(3, 'c'), card(2, 'd')];
  g.discard = [card(9, 'top')];
  const before = g.deck.length;
  const r = g.takeDiscard(p.id, [0, 1, 2]);
  assert.strictEqual(r.success, false);
  assert.strictEqual(p.cards.length, 6);
  assert.strictEqual(g.deck.length, before - 1);
  assert.strictEqual(p.cards[5].up, false);
});

test('CABO 成功：全场最低或并列最低 → 0 分', () => {
  const g = newGame(2);
  const p0 = g.players[0];
  const p1 = g.players[1];
  p0.cards = [card(1), card(1), card(1), card(1)];
  p1.cards = [card(5), card(5), card(5), card(5)];
  g.turn = 0;
  assert.ok(g.callCabo(p0.id).ok);
  assert.strictEqual(g.turn, 1, '轮到下一位做最后行动');
  g.draw(p1.id);
  g.discardDrawn(p1.id);
  assert.strictEqual(g.phase, 'roundOver');
  assert.strictEqual(g.lastResult.caboSuccess, true);
  assert.strictEqual(p0.total, 0);
  assert.strictEqual(p1.total, 20);
});

test('CABO 失败：+10 罚分', () => {
  const g = newGame(2);
  const p0 = g.players[0];
  const p1 = g.players[1];
  p0.cards = [card(5), card(5), card(5), card(5)];
  p1.cards = [card(1), card(1), card(1), card(1)];
  g.turn = 0;
  g.callCabo(p0.id);
  g.draw(p1.id);
  g.discardDrawn(p1.id);
  assert.strictEqual(g.lastResult.caboSuccess, false);
  assert.strictEqual(p0.total, 30);
  assert.strictEqual(p1.total, 4);
});

test('CABO 并列最低视为成功', () => {
  const g = newGame(3);
  g.players.forEach((p) => (p.cards = [card(2), card(2), card(2), card(2)]));
  g.turn = 0;
  g.callCabo('p0');
  while (g.phase === 'play') {
    const t = g.turnPlayer();
    g.draw(t.id);
    g.discardDrawn(t.id);
  }
  assert.strictEqual(g.lastResult.caboSuccess, true);
  assert.strictEqual(g.players[0].total, 0);
});

test('神风特攻队：两张 12 + 两张 13 → 该玩家 0 分，其他 +50', () => {
  const g = newGame(3);
  g.players[1].cards = [card(12), card(12), card(13), card(13)];
  g.players[0].cards = [card(1), card(1), card(1), card(1)];
  g.players[2].cards = [card(2), card(2), card(2), card(2)];
  g.turn = 0;
  g.callCabo('p0');
  while (g.phase === 'play') {
    const t = g.turnPlayer();
    g.draw(t.id);
    g.discardDrawn(t.id);
  }
  const deltas = g.lastResult.deltas;
  assert.deepStrictEqual(deltas, [50, 0, 50]);
});

test('满分重置：累计正好 100 → 50，且整局只触发一次', () => {
  const g = newGame(2);
  const p0 = g.players[0];
  p0.total = 95;
  p0.cards = [card(1), card(1), card(1), card(2)]; // +5 = 100
  g.players[1].cards = [card(5), card(5), card(5), card(5)];
  g.turn = 1;
  g.callCabo('p1');
  while (g.phase === 'play') {
    const t = g.turnPlayer();
    g.draw(t.id);
    g.discardDrawn(t.id);
  }
  assert.strictEqual(p0.total, 50);
  assert.strictEqual(p0.resetUsed, true);

  // 第二次到 100 不再重置
  p0.total = 95;
  g.phase = 'play';
  g.caboId = null;
  g.lastResult = null;
  g.players[1].cards = [card(5), card(5), card(5), card(5)];
  g.turn = 1;
  g.callCabo('p1');
  while (g.phase === 'play') {
    const t = g.turnPlayer();
    g.draw(t.id);
    g.discardDrawn(t.id);
  }
  assert.strictEqual(p0.total, 100);
});

test('结束条件：任意玩家超过 100 分 → 结束，最低分获胜', () => {
  const g = newGame(3);
  g.players[0].total = 98;
  g.players[0].cards = [card(1), card(1), card(1), card(1)]; // +4 = 102
  g.players[1].cards = [card(2), card(2), card(2), card(2)]; // +8
  g.players[2].cards = [card(3), card(3), card(3), card(3)]; // +12
  g.turn = 2;
  g.callCabo('p2'); // p2 牌面 12 分，非最低 → 失败 +10
  while (g.phase === 'play') {
    const t = g.turnPlayer();
    g.draw(t.id);
    g.discardDrawn(t.id);
  }
  assert.strictEqual(g.phase, 'gameOver');
  assert.strictEqual(g.lastResult.gameOver, true);
  assert.deepStrictEqual(g.players.map((x) => x.total), [102, 8, 22]);
  assert.strictEqual(g.player(g.lastResult.winnerId).id, 'p1', '累计最低者获胜');
});

test('摸牌堆摸完 → 本轮直接亮牌', () => {
  const g = newGame(2);
  g.deck = [card(6, 'last')];
  const p = g.turnPlayer();
  g.draw(p.id);
  g.discardDrawn(p.id);
  assert.strictEqual(g.deck.length, 0);
  assert.ok(['roundOver', 'gameOver'].includes(g.phase));
  assert.ok(g.lastResult);
});

test('回合结束后不能继续行动', () => {
  const g = newGame(2);
  g.deck = [card(6, 'last')];
  const p = g.turnPlayer();
  g.draw(p.id);
  g.discardDrawn(p.id);
  assert.ok(!g.draw(g.turnPlayer().id).ok);
});

test('视角隔离：暗牌对任何人都不返回数值', () => {
  const g = newGame(3);
  for (const p of g.players) {
    const view = g.viewFor(p.id);
    const me = view.players.find((x) => x.id === p.id);
    me.cards.forEach((c) => assert.strictEqual(c.v, null, '自己的暗牌也不可见'));
    view.players.forEach((o) => o.cards.forEach((c) => assert.strictEqual(c.v, null)));
  }
  g.players[0].cards[0].up = true;
  const v = g.viewFor('p1').players[0].cards[0];
  assert.notStrictEqual(v.v, null, '明置牌对所有人可见');
});

test('整局模拟：随机打满 200 步不崩溃，分数单调合法', () => {
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const g = newGame(4, seed);
  let steps = 0;
  let rounds = 0;
  while (g.phase !== 'gameOver' && steps < 4000) {
    steps++;
    if (g.phase === 'roundOver') {
      rounds++;
      g.nextRound();
      for (const p of g.players) g.peek(p.id, [0, 1]);
      continue;
    }
    const t = g.turnPlayer();
    if (!t) break;
    const pick = rnd();
    if (g.pending) {
      if (pick < 0.4) g.discardDrawn(t.id);
      else if (pick < 0.75) g.replaceDrawn(t.id, Math.floor(rnd() * t.cards.length));
      else {
        const v = g.pending.card.v;
        if (v >= 7 && v <= 8) g.useSkill(t.id, { cardIndex: Math.floor(rnd() * t.cards.length) });
        else if (v >= 9 && v <= 10) {
          const opp = g.players.find((x) => x.id !== t.id);
          g.useSkill(t.id, { targetPlayerId: opp.id, cardIndex: Math.floor(rnd() * opp.cards.length) });
        } else if (v >= 11 && v <= 12) {
          const opp = g.players.find((x) => x.id !== t.id && x.id !== g.caboId) || g.players.find((x) => x.id !== t.id);
          g.useSkill(t.id, {
            targetPlayerId: opp.id,
            myCardIndex: Math.floor(rnd() * t.cards.length),
            targetCardIndex: Math.floor(rnd() * opp.cards.length),
          });
        } else g.discardDrawn(t.id);
      }
      continue;
    }
    if (pick < 0.5 && g.deck.length > 0 && !g.caboId) g.draw(t.id);
    else if (pick < 0.9) {
      const n = 1 + Math.floor(rnd() * Math.min(3, t.cards.length));
      const idx = [...Array(n)].map((_, i) => i);
      g.takeDiscard(t.id, idx);
    } else if (!g.caboId) g.callCabo(t.id);
    else if (g.deck.length > 0) g.draw(t.id);
    else {
      g.takeDiscard(t.id, [0]);
    }
  }
  assert.strictEqual(g.phase, 'gameOver', `应当正常结束（steps=${steps}, rounds=${rounds}）`);
  assert.ok(g.players.every((p) => Number.isFinite(p.total) && p.total >= 0));
  assert.ok(g.players.every((p) => p.cards.length >= 0 && p.cards.length <= 8));
  console.log('  模拟结果：', g.players.map((p) => `${p.name}=${p.total}`).join(' / '), '轮数', rounds);
});
