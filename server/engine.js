'use strict';

/**
 * CABO 规则引擎（纯逻辑，无 socket 依赖，可单测）
 * -------------------------------------------------
 * 牌组：0 x2 + 1~13 各 4 张 = 54 张（规则原文写 52 张，但构成相加为 54，以构成为准）
 * 手牌：每人 4 张暗牌
 * 回合：摸牌堆抽牌 / 拿弃牌堆顶牌交换 / 喊 CABO
 * 技能：7-8 偷看(自己) 9-10 间谍(看对手) 11-12 交换(盲换)
 */

const RANKS = (() => {
  const arr = [0, 0];
  for (let v = 1; v <= 13; v++) arr.push(v, v, v, v);
  return arr; // 54
})();

const HAND_SIZE = 4;
const PEEK_COUNT = 2;
const GAME_END_SCORE = 100;
const RESET_SCORE = 100;
const RESET_TO = 50;
const CABO_PENALTY = 10;
const KAMIKAZE_BONUS = 50;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rand) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

const isPeek = (v) => v === 7 || v === 8;
const isSpy = (v) => v === 9 || v === 10;
const isSwap = (v) => v === 11 || v === 12;
const hasSkill = (v) => isPeek(v) || isSpy(v) || isSwap(v);
const skillOf = (v) => (isPeek(v) ? 'peek' : isSpy(v) ? 'spy' : isSwap(v) ? 'swap' : null);
const sumCards = (cards) => cards.reduce((a, c) => a + c.v, 0);
const isKamikazeHand = (cards) =>
  cards.length === 4 &&
  cards.filter((c) => c.v === 12).length === 2 &&
  cards.filter((c) => c.v === 13).length === 2;

let uid = 0;
const nextId = (p) => `${p}${++uid}`;

class CaboGame {
  /**
   * @param {{roomCode:string, players:{id:string,name:string}[], seed?:number}} opts
   */
  constructor({ roomCode, players, seed }) {
    this.roomCode = roomCode;
    this.rand = mulberry32(seed == null ? (Math.random() * 2 ** 32) >>> 0 : seed);
    this.players = players.map((p, i) => ({
      id: p.id,
      name: p.name,
      seat: i,
      cards: [],
      total: 0,
      resetUsed: false,
      connected: true,
      avatar: p.avatar || null,
    }));
    this.round = 0;
    this.log = [];
    this.events = [];

    // 回合内状态
    this.phase = 'idle'; // idle | peek | play | reveal | roundOver | gameOver
    this.turn = 0;
    this.roundStarter = 0;
    this.deck = [];
    this.discard = [];
    this.pending = null; // { playerId, card }
    this.skill = null; // { type, playerId }
    this.caboId = null;
    this.finalQueue = [];
    this.peeked = new Set();
    this.lastResult = null;
    this.turnSeq = 0;
  }

  /* ------------------------------------------------------------------ utils */

  push(type, text) {
    this.log.push({ type, text, ts: Date.now(), seq: ++this.turnSeq });
    if (this.log.length > 300) this.log.splice(0, this.log.length - 300);
  }

  player(id) {
    return this.players.find((p) => p.id === id) || null;
  }

  idx(id) {
    return this.players.findIndex((p) => p.id === id);
  }

  turnPlayer() {
    return this.players[this.turn] || null;
  }

  fail(error) {
    return { ok: false, error };
  }

  ok(extra) {
    return { ok: true, ...(extra || {}) };
  }

  requireTurn(playerId) {
    if (this.phase !== 'play') return '当前不是行动阶段';
    const tp = this.turnPlayer();
    if (!tp) return '无行动玩家';
    if (tp.id !== playerId) return '还没轮到你行动';
    return null;
  }

  /* ------------------------------------------------------------- 开局/轮次 */

  startRound() {
    this.round += 1;
    this.events = [];
    this.deck = shuffle(RANKS.map((v) => ({ id: nextId('c'), v, up: false })), this.rand);
    this.discard = [];
    this.pending = null;
    this.skill = null;
    this.caboId = null;
    this.finalQueue = [];
    this.peeked = new Set();
    this.lastResult = null;

    for (const p of this.players) p.cards = [];
    for (let k = 0; k < HAND_SIZE; k++) {
      for (const p of this.players) p.cards.push(this.deck.pop());
    }
    // 弃牌堆起点（明牌）
    const start = this.deck.pop();
    start.up = true;
    this.discard.push(start);

    this.phase = 'peek';
    this.turn = this.roundStarter % this.players.length;
    this.push('system', `—— 第 ${this.round} 轮开始，请各自查看自己 2 张牌 ——`);
    return this.ok();
  }

  peek(playerId, indices) {
    if (this.phase !== 'peek') return this.fail('当前不是查看阶段');
    const p = this.player(playerId);
    if (!p) return this.fail('玩家不存在');
    if (this.peeked.has(playerId)) return this.fail('你已经查看过了');
    if (!Array.isArray(indices) || indices.length !== PEEK_COUNT) return this.fail(`请选择 ${PEEK_COUNT} 张牌`);
    const uniq = [...new Set(indices.map(Number))];
    if (uniq.length !== PEEK_COUNT) return this.fail('请选择不同的两张牌');
    if (uniq.some((i) => i < 0 || i >= p.cards.length)) return this.fail('卡牌位置无效');

    const revealed = uniq.sort((a, b) => a - b).map((i) => ({ index: i, v: p.cards[i].v }));
    this.peeked.add(playerId);
    this.push('peek', `${p.name} 查看了自己的牌`);

    const remaining = this.players.filter((x) => !this.peeked.has(x.id));
    if (remaining.length === 0) {
      this.phase = 'play';
      this.push('system', '全员查看完毕，开始行动');
      for (const x of this.players) {
        if (x.cards.length === 0) x.cards = [];
      }
    }
    return this.ok({ reveals: [{ playerId, cards: revealed }] });
  }

  /* ------------------------------------------------------------------ 行动 */

  draw(playerId) {
    const err = this.requireTurn(playerId);
    if (err) return this.fail(err);
    if (this.pending) return this.fail('请先处理已抽到的牌');
    if (this.deck.length === 0) return this.fail('摸牌堆已空，只能拿弃牌堆顶牌或喊 CABO');

    const p = this.player(playerId);
    const card = this.deck.pop();
    this.pending = { playerId, card };
    this.push('draw', `${p.name} 从摸牌堆抽了一张牌`);
    return this.ok({ privateDraw: { playerId, card } });
  }

  discardDrawn(playerId) {
    const err = this.requireTurn(playerId);
    if (err) return this.fail(err);
    if (!this.pending || this.pending.playerId !== playerId) return this.fail('没有待处理的抽牌');
    const p = this.player(playerId);
    const card = this.pending.card;
    card.up = true;
    this.discard.push(card);
    this.pending = null;
    this.push('discard', `${p.name} 把抽到的 ${card.v} 直接弃掉`);
    this.endTurn();
    return this.ok();
  }

  replaceDrawn(playerId, index) {
    const err = this.requireTurn(playerId);
    if (err) return this.fail(err);
    if (!this.pending || this.pending.playerId !== playerId) return this.fail('没有待处理的抽牌');
    const p = this.player(playerId);
    const i = Number(index);
    if (!Number.isInteger(i) || i < 0 || i >= p.cards.length) return this.fail('卡牌位置无效');

    const card = this.pending.card;
    const old = p.cards[i];
    old.up = true;
    this.discard.push(old);
    card.up = false;
    p.cards[i] = card;
    this.pending = null;
    this.push('replace', `${p.name} 换掉了一张牌（弃掉 ${old.v}）`);
    this.endTurn();
    return this.ok();
  }

  /* ------------------------------------------------------------------ 技能 */

  useSkill(playerId, payload) {
    const err = this.requireTurn(playerId);
    if (err) return this.fail(err);
    if (!this.pending || this.pending.playerId !== playerId) return this.fail('没有待处理的抽牌');
    const p = this.player(playerId);
    const card = this.pending.card;
    const type = skillOf(card.v);
    if (!type) return this.fail('这张牌没有技能');
    payload = payload || {};

    if (type === 'peek') {
      const i = Number(payload.cardIndex);
      if (!Number.isInteger(i) || i < 0 || i >= p.cards.length) return this.fail('卡牌位置无效');
      card.up = true;
      this.discard.push(card);
      this.pending = null;
      this.push('skill', `${p.name} 使用【偷看】看了自己一张牌`);
      const reveal = { playerId, cards: [{ index: i, v: p.cards[i].v }] };
      this.endTurn();
      return this.ok({ reveals: [reveal] });
    }

    if (type === 'spy') {
      const target = this.player(payload.targetPlayerId);
      if (!target || target.id === playerId) return this.fail('请选择一名对手');
      const i = Number(payload.cardIndex);
      if (!Number.isInteger(i) || i < 0 || i >= target.cards.length) return this.fail('卡牌位置无效');
      card.up = true;
      this.discard.push(card);
      this.pending = null;
      this.push('skill', `${p.name} 使用【间谍】看了 ${target.name} 一张牌`);
      const reveal = { playerId, cards: [{ index: i, v: target.cards[i].v }], ownerId: target.id, ownerName: target.name };
      this.endTurn();
      return this.ok({ reveals: [reveal] });
    }

    // swap
    const target = this.player(payload.targetPlayerId);
    if (!target || target.id === playerId) return this.fail('请选择一名对手');
    const mi = Number(payload.myCardIndex);
    const ti = Number(payload.targetCardIndex);
    if (!Number.isInteger(mi) || mi < 0 || mi >= p.cards.length) return this.fail('自己的卡牌位置无效');
    if (!Number.isInteger(ti) || ti < 0 || ti >= target.cards.length) return this.fail('对手的卡牌位置无效');
    if (this.caboId && target.id === this.caboId) return this.fail('不能对已喊 CABO 的玩家使用交换');
    card.up = true;
    this.discard.push(card);
    this.pending = null;
    const tmp = p.cards[mi];
    p.cards[mi] = target.cards[ti];
    target.cards[ti] = tmp;
    p.cards[mi].up = false;
    target.cards[ti].up = false;
    this.push('skill', `${p.name} 使用【交换】与 ${target.name} 盲换了一张牌`);
    this.endTurn();
    return this.ok();
  }

  /* ------------------------------------------------- 拿弃牌堆顶牌（1换1 / 1换多） */

  takeDiscard(playerId, indices) {
    const err = this.requireTurn(playerId);
    if (err) return this.fail(err);
    if (this.pending) return this.fail('请先处理已抽到的牌');
    if (this.discard.length === 0) return this.fail('弃牌堆是空的');
    const p = this.player(playerId);
    const list = [...new Set((indices || []).map(Number))].sort((a, b) => a - b);
    if (list.length === 0) return this.fail('请选择要换出的牌');
    if (list.some((i) => !Number.isInteger(i) || i < 0 || i >= p.cards.length)) return this.fail('卡牌位置无效');

    const top = this.discard[this.discard.length - 1];
    const picked = list.map((i) => p.cards[i]);

    // 1 换 1：必然成功
    if (list.length === 1) {
      const i = list[0];
      const old = p.cards[i];
      this.discard.pop();
      old.up = true;
      this.discard.push(old);
      top.up = false;
      p.cards[i] = top;
      this.push('exchange', `${p.name} 用弃牌堆的 ${old.v} 换走了自己一张牌`);
      this.endTurn();
      return this.ok();
    }

    const first = picked[0].v;
    const same = picked.every((c) => c.v === first);

    if (same) {
      // 1 换多：全部弃掉，只拿回 1 张（顶牌落在最小下标位置）
      this.discard.pop();
      const keepIndex = list[0];
      const dropped = [];
      const nextCards = [];
      p.cards.forEach((c, i) => {
        if (i === keepIndex) {
          c.up = true;
          dropped.push(c);
          nextCards.push(null); // 占位
        } else if (list.includes(i)) {
          c.up = true;
          dropped.push(c);
        } else {
          nextCards.push(c);
        }
      });
      top.up = false;
      p.cards = nextCards.map((c) => (c === null ? top : c));
      this.discard.push(...dropped);
      this.push('exchange', `${p.name} 削牌成功：弃掉 ${picked.length} 张 ${first}，只换回 1 张（手牌 ${p.cards.length} 张）`);
      this.endTurn();
      return this.ok({ success: true, count: picked.length, value: first });
    }

    // 换错惩罚
    this.discard.pop();
    for (const c of picked) c.up = true;
    top.up = false;
    p.cards.push(top);
    let extra = null;
    if (list.length >= 3 && this.deck.length > 0) {
      extra = this.deck.pop();
      extra.up = false;
      p.cards.push(extra);
      this.push('penalty', `${p.name} 换错：牌面不一致，额外盲抽 1 张（手牌 ${p.cards.length} 张）`);
    } else {
      this.push('penalty', `${p.name} 换错：牌面不一致，弃牌堆顶牌变成额外手牌（手牌 ${p.cards.length} 张）`);
    }
    this.endTurn();
    return this.ok({ success: false, values: picked.map((c) => c.v) });
  }

  /* ---------------------------------------------------------------- 喊 CABO */

  callCabo(playerId) {
    const err = this.requireTurn(playerId);
    if (err) return this.fail(err);
    if (this.pending) return this.fail('请先处理抽到的牌再喊 CABO');
    if (this.caboId) return this.fail('已经有人喊过 CABO 了');
    const p = this.player(playerId);
    this.caboId = playerId;
    this.finalQueue = [];
    for (let k = 1; k < this.players.length; k++) {
      this.finalQueue.push(this.players[(this.turn + k) % this.players.length].id);
    }
    this.push('cabo', `🔥 ${p.name} 喊出 CABO！其他玩家各还有最后 1 次行动`);
    if (this.finalQueue.length === 0) {
      this.reveal();
      return this.ok();
    }
    this.turn = this.idx(this.finalQueue.shift());
    return this.ok();
  }

  /* ------------------------------------------------------------------ 结算 */

  endTurn() {
    if (this.phase !== 'play') return;
    // 摸牌堆摸完 → 直接亮牌
    if (!this.caboId && this.deck.length === 0) {
      this.push('system', '摸牌堆已摸完，本轮结束并亮牌');
      this.reveal();
      return;
    }
    if (this.caboId) {
      if (this.finalQueue.length === 0) {
        this.reveal();
        return;
      }
      const nextId_ = this.finalQueue.shift();
      this.turn = this.idx(nextId_);
      if (this.finalQueue.length === 0) {
        // 最后一位玩家行动完后，endTurn 会再次触发 reveal
      }
      return;
    }
    this.turn = (this.turn + 1) % this.players.length;
  }

  reveal() {
    this.phase = this.phase === 'gameOver' ? 'gameOver' : 'reveal';
    for (const p of this.players) for (const c of p.cards) c.up = true;

    const sums = this.players.map((p) => sumCards(p.cards));
    const kamikaze = this.players.map((p) => isKamikazeHand(p.cards));
    let deltas = null;
    let caboSuccess = null;
    let caboIdx = this.caboId ? this.idx(this.caboId) : -1;

    if (kamikaze.some(Boolean)) {
      deltas = this.players.map((_, i) => (kamikaze[i] ? 0 : KAMIKAZE_BONUS));
      this.push('result', `💥 神风特攻队触发！${this.players.filter((_, i) => kamikaze[i]).map((p) => p.name).join('、')} 本轮 0 分，其他玩家各 +${KAMIKAZE_BONUS} 分`);
    } else if (caboIdx >= 0) {
      const min = Math.min(...sums);
      caboSuccess = sums[caboIdx] <= min;
      deltas = sums.map((s, i) => {
        if (i === caboIdx) return caboSuccess ? 0 : s + CABO_PENALTY;
        return s;
      });
      this.push(
        'result',
        caboSuccess
          ? `✅ ${this.players[caboIdx].name} CABO 成功，本轮 0 分`
          : `❌ ${this.players[caboIdx].name} CABO 失败，+${sums[caboIdx] + CABO_PENALTY} 分（含 ${CABO_PENALTY} 罚分）`
      );
    } else {
      deltas = sums;
      this.push('result', '无人喊 CABO，按牌面正常计分');
    }

    const resets = [];
    this.players.forEach((p, i) => {
      p.total += deltas[i];
    });
    this.players.forEach((p, i) => {
      if (p.total === RESET_SCORE && !p.resetUsed) {
        p.total = RESET_TO;
        p.resetUsed = true;
        resets.push({ playerId: p.id, name: p.name });
        this.push('reset', `♻️ ${p.name} 累计正好 100 分，减半重置为 ${RESET_TO} 分`);
      }
    });

    const gameOver = this.players.some((p) => p.total > GAME_END_SCORE);
    let winnerId = null;
    if (gameOver) {
      let best = null;
      this.players.forEach((p, i) => {
        if (!best) {
          best = p;
          return;
        }
        if (p.total < best.total) best = p;
        else if (p.total === best.total) {
          // 平分 → 最后一轮得分低者胜
          if (deltas[i] < deltas[this.idx(best.id)]) best = p;
        }
      });
      winnerId = best.id;
    }

    this.lastResult = {
      round: this.round,
      sums,
      deltas,
      kamikaze,
      caboId: this.caboId,
      caboSuccess,
      resets,
      gameOver,
      winnerId,
      players: this.players.map((p, i) => ({
        id: p.id,
        name: p.name,
        cards: p.cards.map((c) => c.v),
        sum: sums[i],
        delta: deltas[i],
        total: p.total,
      })),
    };
    this.phase = gameOver ? 'gameOver' : 'roundOver';
    this.push('system', gameOver ? `🏆 游戏结束！${this.player(winnerId)?.name} 获胜` : `第 ${this.round} 轮结算完毕`);
    return this.ok({ result: this.lastResult });
  }

  nextRound() {
    if (this.phase !== 'roundOver') return this.fail('当前不能开始下一轮');
    this.roundStarter = (this.roundStarter + 1) % this.players.length;
    return this.startRound();
  }

  /* ------------------------------------------------------------------ 视图 */

  viewFor(playerId) {
    const me = this.player(playerId);
    const tp = this.turnPlayer();
    const isMyTurn = !!(tp && tp.id === playerId) && this.phase === 'play';
    const canDraw = isMyTurn && !this.pending && this.deck.length > 0;
    const canTakeDiscard = isMyTurn && !this.pending && this.discard.length > 0;
    const canCabo = isMyTurn && !this.pending && !this.caboId;

    return {
      roomCode: this.roomCode,
      phase: this.phase,
      round: this.round,
      turnPlayerId: tp ? tp.id : null,
      deckCount: this.deck.length,
      discardTop: this.discard.length ? { v: this.discard[this.discard.length - 1].v, id: this.discard[this.discard.length - 1].id } : null,
      discardCount: this.discard.length,
      caboId: this.caboId,
      finalQueue: this.finalQueue.slice(),
      pending: this.pending && this.pending.playerId === playerId ? { v: this.pending.card.v, id: this.pending.card.id } : null,
      pendingOther: this.pending && this.pending.playerId !== playerId ? this.pending.playerId : null,
      canDraw,
      canTakeDiscard,
      canCabo,
      youId: playerId,
      yourTurn: isMyTurn,
      hasPeeked: this.peeked.has(playerId),
      lastResult: this.lastResult,
      players: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        seat: p.seat,
        total: p.total,
        connected: p.connected,
        isTurn: !!(tp && tp.id === p.id),
        isMe: p.id === playerId,
        isCabo: p.id === this.caboId,
        cardCount: p.cards.length,
        cards: p.cards.map((c) => ({
          id: c.id,
          up: c.up,
          v: c.up ? c.v : null,
        })),
      })),
      log: this.log.slice(-60),
    };
  }
}

module.exports = {
  CaboGame,
  RANKS,
  HAND_SIZE,
  PEEK_COUNT,
  GAME_END_SCORE,
  RESET_SCORE,
  RESET_TO,
  CABO_PENALTY,
  KAMIKAZE_BONUS,
  sumCards,
  isKamikazeHand,
  skillOf,
  hasSkill,
  mulberry32,
};
