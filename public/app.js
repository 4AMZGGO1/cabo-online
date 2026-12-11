/* ================= CABO 客户端 ================= */
(function () {
  'use strict';

  const socket = io({ autoConnect: true, reconnection: true, reconnectionDelay: 600 });

  const S = {
    room: null,
    state: null,
    meId: null,
    name: localStorage.getItem('cabo_name') || '',
    mode: 'idle', // idle | peek | replace | exchange | skill-peek | skill-spy | skill-swap-my | skill-swap-their
    selected: [], // [{ownerId, index}]
    tempReveal: {}, // cardId -> {v, until}
    voice: null,
    voiceOn: false,
    overlay: null, // 'result' | 'help' | null
    swapping: null, // {myCardIndex}
    speaking: new Set(),
    mutedPeers: new Set(),
  };

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => [...(root || document).querySelectorAll(sel)];

  /* ------------------------------- 工具 ------------------------------- */

  function toast(text, type) {
    const wrap = $('#toastWrap');
    const el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.textContent = text;
    wrap.appendChild(el);
    setTimeout(() => {
      el.style.transition = 'opacity .3s, transform .3s';
      el.style.opacity = '0';
      el.style.transform = 'translateY(-8px)';
      setTimeout(() => el.remove(), 320);
    }, 2200);
  }

  function skillName(v) {
    if (v === 7 || v === 8) return '偷看';
    if (v === 9 || v === 10) return '间谍';
    if (v === 11 || v === 12) return '交换';
    return '';
  }
  const hasSkill = (v) => v >= 7 && v <= 12;

  function initial(name) {
    return (name || '?').trim().slice(0, 1).toUpperCase();
  }

  const CARDS = window.CABO_CARDS;

  function cardEl(card, opts) {
    opts = opts || {};
    const revealed = card.up || (card.v !== null && card.v !== undefined) || S.tempReveal[card.id];
    const val = card.v !== null && card.v !== undefined ? card.v : S.tempReveal[card.id] ? S.tempReveal[card.id].v : null;
    const el = document.createElement('div');
    el.className = 'card ' + (revealed ? 'face-up' : 'face-down');
    if (opts.small) el.classList.add('small');
    if (opts.clickable) el.classList.add('clickable');
    if (opts.selected) el.classList.add('selected');
    if (opts.hot) el.classList.add('hot');
    if (opts.dim) el.classList.add('dim');
    if (opts.extraClass) el.classList.add(opts.extraClass);
    el.dataset.owner = opts.ownerId || '';
    el.dataset.index = opts.index != null ? opts.index : '';

    const inner = document.createElement('div');
    inner.className = 'inner';
    const back = document.createElement('div');
    back.className = 'back';
    back.innerHTML = CARDS.backSvg();

    const front = document.createElement('div');
    front.className = 'front';
    if (revealed && val !== null) {
      front.innerHTML = CARDS.frontSvg(val, { compact: !!(opts.compact || opts.small) });
      el.title = `${val} · ${CARDS.CARD_TITLES[val] || ''}${hasSkill(val) ? '（' + skillName(val) + '）' : ''}`;
    }
    inner.appendChild(back);
    inner.appendChild(front);
    el.appendChild(inner);
    return el;
  }

  function initArtwork() {
    const box = $('#heroBox');
    if (box) box.innerHTML = CARDS.boxCoverSvg();

    const fan = $('#heroFan');
    if (fan) {
      fan.innerHTML = [0, 1, 2, 3, 9]
        .map((v) => `<div class="hero-fan-card" title="${v} · ${CARDS.CARD_TITLES[v]}">${CARDS.frontSvg(v)}</div>`)
        .join('');
    }

    const preview = $('#lobbyCardPreview');
    if (preview) {
      const items = [
        { v: 0, label: '0 独角兽' },
        { v: 7, label: '7/8 偷看' },
        { v: 9, label: '9/10 间谍' },
        { v: 11, label: '11/12 交换' },
      ];
      preview.innerHTML = items
        .map(
          (it) =>
            `<div class="quick-skill-card"><div class="mini-art">${CARDS.frontSvg(it.v, { compact: true })}</div><span>${it.label}</span></div>`
        )
        .join('');
    }

    const gallery = $('#cardGallery');
    if (gallery) {
      const cards = [];
      for (let v = 0; v <= 13; v++) {
        cards.push(
          `<div class="gallery-item"><div class="gallery-card">${CARDS.frontSvg(v, { compact: true })}</div><span class="gallery-cap">${v} ${CARDS.CARD_TITLES[v]}</span></div>`
        );
      }
      gallery.innerHTML = cards.join('');
    }
  }

  /* ------------------------------- 屏幕切换 ------------------------------- */

  function showScreen(id) {
    ['joinScreen', 'lobbyScreen', 'tableScreen'].forEach((s) => {
      $('#' + s).classList.toggle('hidden', s !== id);
    });
    $('#roomChip').classList.toggle('hidden', !S.room);
    $('#leaveBtn').classList.toggle('hidden', !S.room);
  }

  /* ------------------------------- 加入 / 房间 ------------------------------- */

  // 座位身份用 sessionStorage：同一标签页刷新可恢复座位，不同标签页可开多个玩家
  function storeMember(code, id) {
    try {
      sessionStorage.setItem('cabo_member_' + code, id);
      sessionStorage.setItem('cabo_last_room', code);
    } catch (_) {}
  }
  function getMember(code) {
    try {
      return sessionStorage.getItem('cabo_member_' + code);
    } catch (_) {
      return null;
    }
  }

  function join(code) {
    const name = ($('#nameInput').value || '').trim() || S.name || '玩家';
    localStorage.setItem('cabo_name', name);
    S.name = name;
    const memberId = code ? getMember(code) : null;
    socket.emit('join', { code: code || null, name, memberId }, (res) => {
      if (!res || !res.ok) {
        $('#joinHint').textContent = (res && res.error) || '加入失败';
        return;
      }
      S.meId = res.memberId;
      storeMember(res.code, res.memberId);
      S.room = res.lobby;
      renderLobby(res.lobby);
      history.replaceState(null, '', '?room=' + res.code);
      toast('已进入房间 ' + res.code, 'ok');
    });
  }

  $('#createBtn').addEventListener('click', () => join(null));
  $('#joinBtn').addEventListener('click', () => {
    const code = ($('#codeInput').value || '').trim().toUpperCase();
    if (code.length < 4) return ($('#joinHint').textContent = '请输入正确的房间号');
    join(code);
  });
  $('#codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#joinBtn').click(); });
  $('#nameInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#createBtn').click(); });

  $('#copyCodeBtn').addEventListener('click', () => {
    if (!S.room) return;
    navigator.clipboard.writeText(S.room.code).then(() => toast('房间号已复制', 'ok'), () => toast('复制失败'));
  });
  $('#inviteBtn').addEventListener('click', () => {
    if (!S.room) return;
    const url = location.origin + '/?room=' + S.room.code;
    navigator.clipboard.writeText(url).then(() => toast('邀请链接已复制', 'ok'), () => toast(url));
  });

  $('#leaveBtn').addEventListener('click', () => {
    socket.emit('leave');
    if (S.voice && S.voiceOn) S.voice.stop();
    S.voiceOn = false;
    S.room = null;
    S.state = null;
    S.meId = null;
    hideOverlay();
    history.replaceState(null, '', '/');
    showScreen('joinScreen');
    renderVoiceBar();
  });

  function renderLobby(lobby) {
    if (!lobby) return;
    S.room = lobby;
    $('#roomCodeLabel').textContent = lobby.code;
    $('#roomChip').classList.remove('hidden');
    $('#leaveBtn').classList.remove('hidden');

    if (!lobby.started) {
      showScreen('lobbyScreen');
      const grid = $('#lobbyGrid');
      grid.innerHTML = '';
      const slots = Math.max(4, lobby.members.length);
      for (let i = 0; i < slots; i++) {
        const m = lobby.members[i];
        const el = document.createElement('div');
        el.className = 'seat-card' + (m ? '' : ' empty') + (m && m.id === S.meId ? ' me' : '');
        if (!m) {
          el.innerHTML = `<div class="seat-avatar">+</div><div class="seat-name">等待加入</div>`;
        } else {
          el.innerHTML = `
            <div class="seat-avatar">${initial(m.name)}</div>
            <div class="seat-name">${escapeHtml(m.name)}${m.id === S.meId ? ' (我)' : ''}</div>
            <div class="seat-badges">
              ${m.isHost ? '<span class="seat-badge">房主</span>' : ''}
              ${lobby.voice.includes(m.id) ? '<span class="seat-badge voice">语音中</span>' : ''}
              ${m.connected ? '' : '<span class="seat-badge off">离线</span>'}
            </div>`;
        }
        grid.appendChild(el);
      }
      const isHost = lobby.hostId === S.meId;
      const startBtn = $('#startBtn');
      startBtn.disabled = !isHost || lobby.members.length < 2;
      startBtn.textContent = isHost ? (lobby.members.length < 2 ? '至少 2 人才能开始' : '开始游戏') : '等待房主开始';
      $('#lobbySub').textContent = `${lobby.members.length} / 4 人`;
      renderChatInto($('#lobbyChat'), lobby.chat);
    }
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function renderChatInto(el, list) {
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    el.innerHTML = '';
    (list || []).forEach((m) => {
      const d = document.createElement('div');
      d.className = 'msg' + (m.fromId ? '' : ' sys');
      if (m.fromId) {
        const who = document.createElement('span');
        who.className = 'who';
        who.textContent = m.from + '：';
        d.appendChild(who);
      }
      d.appendChild(document.createTextNode(m.text));
      el.appendChild(d);
    });
    if (atBottom) el.scrollTop = el.scrollHeight;
  }

  $('#startBtn').addEventListener('click', () => socket.emit('start'));

  $('#lobbyChatForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#lobbyChatInput').value.trim();
    if (!v) return;
    socket.emit('chat', { text: v });
    $('#lobbyChatInput').value = '';
  });
  $('#gameChatForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#gameChatInput').value.trim();
    if (!v) return;
    socket.emit('chat', { text: v });
    $('#gameChatInput').value = '';
  });

  /* ------------------------------- 牌桌渲染 ------------------------------- */

  function renderTable(st) {
    S.state = st;
    showScreen('tableScreen');
    $('#roomCodeLabel').textContent = st.roomCode;
    $('#roomChip').classList.remove('hidden');

    const me = st.players.find((p) => p.isMe);
    const opps = st.players.filter((p) => !p.isMe);

    // 对手
    const oppWrap = $('#opponents');
    oppWrap.innerHTML = '';
    opps.forEach((p) => {
      const el = document.createElement('div');
      el.className = 'opp' + (p.isTurn ? ' turn' : '');
      const head = document.createElement('div');
      head.className = 'opp-head';
      head.innerHTML = `
        <span class="seat-avatar" style="width:22px;height:22px;font-size:10px">${initial(p.name)}</span>
        <span class="opp-name">${escapeHtml(p.name)}</span>
        ${p.isCabo ? '<span class="badge-cabo">CABO</span>' : ''}
        ${p.connected ? '' : '<span class="badge-off">离线</span>'}
        <span class="opp-total">${p.total} 分</span>`;
      const cards = document.createElement('div');
      cards.className = 'opp-cards';
      const canTarget = ['skill-spy', 'skill-swap-their'].includes(S.mode) && !p.isMe;
      p.cards.forEach((c, i) => {
        const sel = S.selected.some((s) => s.ownerId === p.id && s.index === i);
        cards.appendChild(
          cardEl(c, {
            ownerId: p.id,
            index: i,
            compact: true,
            clickable: canTarget,
            selected: sel,
            dim: canTarget && !sel,
            hot: !!(S.tempReveal[c.id] && S.tempReveal[c.id].hot),
          })
        );
      });
      el.appendChild(head);
      el.appendChild(cards);
      oppWrap.appendChild(el);
    });

    // 中央：实体叠放摸牌堆 & 弃牌堆
    const canQuickDraw = st.phase === 'play' && st.yourTurn && !st.pending && S.mode === 'idle' && st.deckCount > 0;
    const deck = $('#deckStack');
    deck.innerHTML = '';
    deck.classList.toggle('can-draw', canQuickDraw);
    deck.title = canQuickDraw ? '点击从摸牌堆抽一张牌' : '';
    if (st.deckCount > 0) {
      const layers = st.deckCount > 12 ? 3 : st.deckCount > 3 ? 2 : 1;
      for (let i = 0; i < layers; i++) {
        deck.appendChild(cardEl({ id: 'dk' + i, up: false, v: null }));
      }
    } else {
      deck.innerHTML = '<div class="pile-empty-slot">已摸空</div>';
    }
    $('#deckCount').textContent = st.deckCount + ' 张';

    const canQuickTake =
      st.phase === 'play' && st.yourTurn && !st.pending && S.mode === 'idle' && !!st.discardTop && !!st.canTakeDiscard;
    const slot = $('#discardSlot');
    slot.innerHTML = '';
    slot.classList.toggle('can-take', canQuickTake);
    slot.title = canQuickTake ? '点击拿弃牌堆顶牌与手牌交换' : '';
    if (st.discardTop) {
      if (st.discardCount > 1) {
        slot.appendChild(cardEl({ id: 'dunder', up: false, v: null }, { extraClass: 'discard-under' }));
      }
      slot.appendChild(cardEl({ id: st.discardTop.id, up: true, v: st.discardTop.v }, { hot: true }));
    } else {
      slot.innerHTML = '<div class="pile-empty-slot">暂无弃牌</div>';
    }
    $('#discardCount').textContent = st.discardCount + ' 张';

    // 回合提示
    const turnP = st.players.find((p) => p.isTurn);
    const ti = $('#turnIndicator');
    if (st.phase === 'peek') ti.textContent = st.hasPeeked ? '等待其他玩家查看…' : '查看你的 2 张牌';
    else if (st.phase === 'play') ti.textContent = st.yourTurn ? '轮到你行动' : turnP ? `${turnP.name} 行动中…` : '';
    else ti.textContent = '';
    ti.classList.toggle('my-turn', (st.phase === 'play' && st.yourTurn) || (st.phase === 'peek' && !st.hasPeeked));

    // 我的手牌
    $('#myName').textContent = me ? me.name : '我';
    $('#myTotal').textContent = (me ? me.total : 0) + ' 分';
    const tags = $('#meTags');
    tags.innerHTML = '';
    if (me && me.isCabo) {
      const b = document.createElement('span');
      b.className = 'badge-cabo';
      b.textContent = 'CABO';
      tags.appendChild(b);
    }
    const hand = $('#myHand');
    hand.innerHTML = '';
    const myModes = ['peek', 'replace', 'exchange', 'skill-peek', 'skill-swap-my'];
    const myClickable = me && myModes.includes(S.mode);
    (me ? me.cards : []).forEach((c, i) => {
      const sel = S.selected.some((s) => s.ownerId === me.id && s.index === i);
      hand.appendChild(
        cardEl(c, {
          ownerId: me.id,
          index: i,
          clickable: myClickable,
          selected: sel,
          hot: !!(S.tempReveal[c.id] && S.tempReveal[c.id].hot),
        })
      );
    });

    // 抽到的牌
    const dz = $('#drawnZone');
    if (st.pending) {
      dz.classList.remove('hidden');
      const v = st.pending.v;
      const sk = hasSkill(v) ? `<div class="dz-skill">可发动技能 · ${skillName(v)}</div>` : '';
      dz.innerHTML = '';
      dz.appendChild(cardEl({ id: 'pending', up: true, v }, { hot: true }));
      const meta = document.createElement('div');
      meta.className = 'drawn-meta';
      meta.innerHTML = `<div class="dz-label">你抽到的牌</div><div class="dz-title">${v} · ${CARDS.CARD_TITLES[v] || ''}</div>${sk}`;
      dz.appendChild(meta);
    } else {
      dz.classList.add('hidden');
    }

    renderActionBar(st);
    renderSelectionBar(st);
    renderLog(st);
    renderScores(st);
    renderChatInto($('#gameChat'), S.room ? S.room.chat : []);
    renderOverlay(st);
  }

  function btn(label, cls, onClick, disabled) {
    const b = document.createElement('button');
    b.className = 'btn ' + (cls || 'ghost');
    b.textContent = label;
    if (disabled) b.disabled = true;
    b.addEventListener('click', onClick);
    return b;
  }

  function renderActionBar(st) {
    const bar = $('#actionBar');
    bar.innerHTML = '';
    if (st.phase === 'peek') {
      if (st.hasPeeked) bar.appendChild(btn('已查看，等待其他玩家…', 'ghost', () => {}, true));
      else bar.appendChild(btn(`请选择 ${2 - S.selected.length} 张自己的牌查看`, 'ghost', () => {}, true));
      return;
    }
    if (st.phase !== 'play') return;
    if (S.mode !== 'idle' && S.mode !== 'peek') return;

    if (st.pending) {
      bar.appendChild(btn('直接弃掉', 'ghost', () => socket.emit('discardDrawn')));
      bar.appendChild(btn('替换一张', 'primary', () => setMode('replace')));
      if (hasSkill(st.pending.v)) {
        const v = st.pending.v;
        const label = `发动技能 · ${skillName(v)}`;
        bar.appendChild(btn(label, 'skill-btn', () => setMode(v <= 8 ? 'skill-peek' : v <= 10 ? 'skill-spy' : 'skill-swap-my')));
      }
      return;
    }

    if (!st.yourTurn) {
      bar.appendChild(btn('等待其他玩家行动…', 'ghost', () => {}, true));
      return;
    }

    bar.appendChild(btn(`抽一张牌${st.deckCount ? '' : '（牌堆已空）'}`, 'primary', () => socket.emit('draw'), st.deckCount === 0));
    bar.appendChild(
      btn(
        st.discardTop ? `拿弃牌堆顶 [${st.discardTop.v}]` : '拿弃牌堆顶',
        'ghost',
        () => setMode('exchange'),
        !st.discardTop || !st.canTakeDiscard
      )
    );
    bar.appendChild(btn('喊 CABO！', 'danger', () => socket.emit('callCabo')));
  }

  function renderSelectionBar(st) {
    const bar = $('#selectionBar');
    bar.innerHTML = '';
    if (S.mode === 'idle' || S.mode === 'peek') {
      bar.classList.add('hidden');
      return;
    }
    bar.classList.remove('hidden');
    const hint = document.createElement('span');
    hint.className = 'hintline';
    const n = S.selected.length;

    if (S.mode === 'exchange') {
      hint.textContent = `选你要换出的牌（1 换 1；多张必须数字相同）· 已选 ${n} 张`;
      bar.appendChild(hint);
      bar.appendChild(btn('确认交换', 'primary', () => {
        if (n === 0) return toast('请选择要换出的牌', 'error');
        socket.emit('takeDiscard', { indices: S.selected.map((s) => s.index) });
        setMode('idle');
      }));
    } else if (S.mode === 'skill-swap-their') {
      hint.textContent = '选择对手的一张牌进行盲换';
      bar.appendChild(hint);
    } else if (S.mode === 'skill-swap-my') {
      hint.textContent = `选择你的一张牌与对手交换 · 已选 ${n}/1`;
      bar.appendChild(hint);
    } else {
      hint.textContent = '选择一张牌';
      bar.appendChild(hint);
    }
    bar.appendChild(btn('取消', 'ghost', () => setMode('idle')));
  }

  function renderLog(st) {
    const el = $('#logList');
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    el.innerHTML = '';
    (st.log || []).forEach((e) => {
      const d = document.createElement('div');
      d.className = 'entry ' + (e.type || '');
      d.textContent = e.text;
      el.appendChild(d);
    });
    if (atBottom) el.scrollTop = el.scrollHeight;
  }

  function renderScores(st) {
    const el = $('#scoreList');
    el.innerHTML = '';
    const sorted = [...st.players].sort((a, b) => a.total - b.total);
    sorted.forEach((p, i) => {
      const row = document.createElement('div');
      row.className = 'score-row' + (i === 0 ? ' lead' : '');
      row.innerHTML = `<span class="rank-no">${i + 1}</span><span class="sn">${escapeHtml(p.name)}${p.isMe ? ' (我)' : ''}</span><span class="sv">${p.total}</span>`;
      el.appendChild(row);
    });
  }

  /* ------------------------------- 交互状态机 ------------------------------- */

  function setMode(mode) {
    S.mode = mode;
    S.selected = [];
    if (S.state) renderTable(S.state);
  }

  document.addEventListener('click', (e) => {
    const card = e.target.closest('.card.clickable');
    if (!card) return;
    const ownerId = card.dataset.owner;
    const index = Number(card.dataset.index);
    if (Number.isNaN(index) || !ownerId) return;
    onCardClick(ownerId, index);
  });

  function onCardClick(ownerId, index) {
    const st = S.state;
    if (!st || st.phase === 'idle') return;
    const isMine = ownerId === st.youId;
    const sel = S.selected;
    const toggle = () => {
      const at = sel.findIndex((s) => s.ownerId === ownerId && s.index === index);
      if (at >= 0) sel.splice(at, 1);
      else sel.push({ ownerId, index });
    };

    switch (S.mode) {
      case 'peek':
        if (st.hasPeeked) return;
        toggle();
        renderTable(st);
        if (S.selected.length === 2) {
          const idx = S.selected.map((s) => s.index);
          setMode('idle');
          socket.emit('peek', { indices: idx });
        }
        return;
      case 'replace':
        if (!isMine) return;
        socket.emit('replaceDrawn', { index });
        setMode('idle');
        return;
      case 'exchange':
        if (!isMine) return;
        toggle();
        renderTable(st);
        return;
      case 'skill-peek':
        if (!isMine) return;
        socket.emit('skill', { cardIndex: index });
        setMode('idle');
        return;
      case 'skill-spy':
        if (isMine) return;
        socket.emit('skill', { targetPlayerId: ownerId, cardIndex: index });
        setMode('idle');
        return;
      case 'skill-swap-my':
        if (!isMine) return;
        S.swapping = { myCardIndex: index };
        setMode('skill-swap-their');
        return;
      case 'skill-swap-their':
        if (isMine) return;
        socket.emit('skill', { targetPlayerId: ownerId, targetCardIndex: index, myCardIndex: S.swapping ? S.swapping.myCardIndex : 0 });
        S.swapping = null;
        setMode('idle');
        return;
      default:
        return;
    }
  }

  /* ------------------------------- 结算浮层 ------------------------------- */

  function renderOverlay(st) {
    const r = st.lastResult;
    if (r && (st.phase === 'roundOver' || st.phase === 'gameOver')) {
      const card = $('#resultOverlay');
      card.classList.remove('hidden');
      S.overlay = 'result';
      $('#resultTitle').textContent =
        st.phase === 'gameOver'
          ? `🏆 游戏结束 · ${r.players.find((p) => p.id === r.winnerId)?.name || ''} 获胜`
          : `第 ${r.round} 轮结算`;

      const table = $('#resultTable');
      table.innerHTML = '';
      const sorted = [...r.players].sort((a, b) => b.delta - a.delta);
      sorted.forEach((p) => {
        const row = document.createElement('div');
        row.className = 'res-row' + (p.id === r.winnerId ? ' winner' : '');
        const chips = p.cards.map((v) => CARDS.miniCardHtml(v)).join('');
        const isCabo = p.id === r.caboId;
        row.innerHTML = `
          <span class="rn">${escapeHtml(p.name)}${p.id === S.meId ? ' (我)' : ''}${isCabo ? ' 🔥' : ''}</span>
          <span class="rcards">${chips}</span>
          <span class="rsum">牌面 ${p.sum}</span>
          <span class="rdelta ${p.delta === 0 ? 'zero' : ''}">${p.delta > 0 ? '+' : ''}${p.delta}</span>
          <span class="rtotal">共 ${p.total}</span>`;
        table.appendChild(row);
      });

      const actions = $('#resultActions');
      actions.innerHTML = '';
      const isHost = S.room && S.room.hostId === S.meId;
      if (st.phase === 'gameOver') {
        if (isHost) actions.appendChild(btn('再来一局', 'primary', () => { hideOverlay(); socket.emit('nextRound'); }));
        else actions.appendChild(btn('等待房主开新局', 'ghost', () => {}, true));
      } else if (isHost) {
        actions.appendChild(btn('开始下一轮', 'primary', () => { hideOverlay(); socket.emit('nextRound'); }));
      } else {
        actions.appendChild(btn('等待房主开始下一轮', 'ghost', () => {}, true));
      }
    } else if (S.overlay === 'result') {
      hideOverlay();
    }
  }

  function hideOverlay() {
    $('#resultOverlay').classList.add('hidden');
    S.overlay = null;
  }

  /* ------------------------------- 语音 ------------------------------- */

  function renderVoiceBar() {
    const on = S.voiceOn;
    $('#voiceBtn').classList.toggle('on', on);
    $('#muteBtn').classList.toggle('hidden', !on);
    const peers = $('#voicePeers');
    peers.innerHTML = '';
    if (!on || !S.room) return;
    const ids = [...(S.voice ? S.voice.pcs.keys() : [])];
    ids.forEach((id) => {
      const m = S.room.members.find((x) => x.id === id);
      if (!m) return;
      const d = document.createElement('div');
      d.className = 'voice-avatar' + (S.speaking.has(id) ? ' speaking' : '') + (S.mutedPeers.has(id) ? ' muted' : '');
      d.textContent = initial(m.name);
      d.title = m.name;
      peers.appendChild(d);
    });
  }

  function initVoice() {
    const v = new VoiceChat(socket);
    S.voice = v;
    v.onPeers = () => renderVoiceBar();
    v.onSpeaking = ({ id, speaking }) => {
      if (id === 'me') return;
      if (speaking) S.speaking.add(id);
      else S.speaking.delete(id);
      renderVoiceBar();
    };
    v.onState = ({ id, muted }) => {
      if (muted) S.mutedPeers.add(id);
      else S.mutedPeers.delete(id);
      renderVoiceBar();
    };
    v.onError = (msg) => toast(msg, 'error');
  }

  $('#voiceBtn').addEventListener('click', async () => {
    if (!S.voice) initVoice();
    if (S.voiceOn) {
      S.voice.stop();
      S.voiceOn = false;
      S.speaking.clear();
      toast('语音已关闭');
    } else {
      const ok = await S.voice.start();
      S.voiceOn = !!ok;
      if (ok) toast('语音已开启', 'ok');
    }
    renderVoiceBar();
  });

  $('#muteBtn').addEventListener('click', () => {
    if (!S.voice) return;
    const muted = S.voice.toggleMute();
    $('#muteBtn').textContent = muted ? '🔇' : '🔊';
    toast(muted ? '已静音' : '已取消静音');
  });

  /* ------------------------------- 其它 UI ------------------------------- */

  $$('.tab').forEach((t) => {
    t.addEventListener('click', () => {
      $$('.tab').forEach((x) => x.classList.remove('active'));
      $$('.tab-pane').forEach((x) => x.classList.remove('active'));
      t.classList.add('active');
      $('#pane-' + t.dataset.tab).classList.add('active');
    });
  });

  $('#panelToggle').addEventListener('click', () => $('.sidebar').classList.toggle('open'));
  $('#helpBtn').addEventListener('click', () => $('#helpOverlay').classList.remove('hidden'));
  $('#closeHelpBtn').addEventListener('click', () => $('#helpOverlay').classList.add('hidden'));
  $('#helpOverlay').addEventListener('click', (e) => {
    if (e.target.id === 'helpOverlay') $('#helpOverlay').classList.add('hidden');
  });

  /* ------------------------------- socket 事件 ------------------------------- */

  socket.on('room', (lobby) => {
    S.room = lobby;
    renderLobby(lobby);
    if (lobby.started && !S.state) showScreen('tableScreen');
    renderVoiceBar();
  });

  socket.on('state', (st) => {
    // 清理过期的临时揭示
    const now = Date.now();
    for (const k of Object.keys(S.tempReveal)) if (S.tempReveal[k].until < now) delete S.tempReveal[k];
    if (S.mode !== 'idle' && st.phase !== 'play' && st.phase !== 'peek') setModeSilent('idle');
    if (st.phase === 'peek') {
      if (st.hasPeeked && S.mode === 'peek') setModeSilent('idle');
      if (!st.hasPeeked && S.mode === 'idle') setModeSilent('peek');
    }
    renderTable(st);
  });

  function setModeSilent(mode) {
    S.mode = mode;
    S.selected = [];
    S.swapping = null;
  }

  socket.on('chat', (msg) => {
    if (!S.room) return;
    S.room.chat = [...(S.room.chat || []), msg].slice(-100);
    renderChatInto($('#lobbyChat'), S.room.chat);
    renderChatInto($('#gameChat'), S.room.chat);
  });

  socket.on('toast', ({ text, type }) => toast(text, type));

  socket.on('reveal', ({ cards, ownerId }) => {
    const owner = S.state && S.state.players.find((p) => p.id === (ownerId || S.meId));
    (cards || []).forEach((c) => {
      const card = owner && owner.cards ? owner.cards[c.index] : null;
      const key = card ? card.id : 'peek-' + (ownerId || 'me') + '-' + c.index;
      S.tempReveal[key] = { v: c.v, until: Date.now() + 5000, hot: true };
    });
    if (S.state) renderTable(S.state);
    setTimeout(() => {
      const now = Date.now();
      for (const k of Object.keys(S.tempReveal)) if (S.tempReveal[k].until < now) delete S.tempReveal[k];
      if (S.state) renderTable(S.state);
    }, 5200);
  });

  socket.on('private-card', ({ v }) => {
    S.tempReveal['pending'] = { v, until: Date.now() + 60000, hot: true };
  });

  socket.on('disconnect', () => {
    toast('与服务器断开，正在重连…', 'error');
  });
  socket.on('connect', () => {
    if (!S.room && S.pendingJoin) {
      const code = S.pendingJoin;
      S.pendingJoin = null;
      const memberId = getMember(code);
      socket.emit('join', { code, name: S.name || '玩家', memberId }, (res) => {
        if (res && res.ok) {
          S.meId = res.memberId;
          storeMember(res.code, res.memberId);
          S.room = res.lobby;
          renderLobby(res.lobby);
        } else {
          $('#joinHint').textContent = (res && res.error) || '';
        }
      });
      return;
    }
    if (S.room && S.meId) {
      socket.emit('join', { code: S.room.code, name: S.name, memberId: S.meId }, (res) => {
        if (res && res.ok) {
          S.meId = res.memberId;
          storeMember(res.code, res.memberId);
          S.room = res.lobby;
          renderLobby(res.lobby);
        }
      });
    }
  });

  $('#deckStack').addEventListener('click', () => {
    const st = S.state;
    if (!st || st.phase !== 'play' || !st.yourTurn || st.pending || S.mode !== 'idle' || st.deckCount === 0) return;
    socket.emit('draw');
  });

  $('#discardSlot').addEventListener('click', () => {
    const st = S.state;
    if (!st || st.phase !== 'play' || !st.yourTurn || st.pending || S.mode !== 'idle' || !st.discardTop || !st.canTakeDiscard) return;
    setMode('exchange');
  });

  /* ------------------------------- 启动 ------------------------------- */

  (function boot() {
    initArtwork();
    $('#nameInput').value = S.name;
    const code = (new URLSearchParams(location.search).get('room') || '').toUpperCase();
    if (code) {
      $('#codeInput').value = code;
      if (getMember(code)) S.pendingJoin = code;
    }
    showScreen('joinScreen');
    initVoice();
  })();
})();
