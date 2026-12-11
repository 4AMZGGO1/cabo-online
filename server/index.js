'use strict';

const path = require('path');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');
const { CaboGame } = require('./engine');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const MAX_PLAYERS = 4;
const MIN_PLAYERS = 2;

const app = express();
let server;
if (process.env.SSL_KEY && process.env.SSL_CERT) {
  // 局域网/公网部署时用 HTTPS，浏览器才允许使用麦克风
  const fs = require('fs');
  server = require('https').createServer(
    { key: fs.readFileSync(process.env.SSL_KEY), cert: fs.readFileSync(process.env.SSL_CERT) },
    app
  );
} else {
  server = http.createServer(app);
}
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
  // 后台标签页会被浏览器节流，心跳参数放宽，配合断线重连
  pingTimeout: 45000,
  pingInterval: 25000,
});

app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'] }));

app.get('/debug/rooms', (_req, res) => {
  res.json(
    [...rooms.values()].map((r) => ({
      code: r.code,
      hostId: r.hostId,
      phase: r.game ? r.game.phase : null,
      members: r.members.map((m) => ({ id: m.id, name: m.name, socket: m.socketId, connected: m.connected })),
    }))
  );
});

app.get('/health', (_req, res) => {
  res.json({ ok: true, rooms: rooms.size, uptime: process.uptime() });
});

/** @type {Map<string, Room>} */
const rooms = new Map();

function makeCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = Array.from({ length: 5 }, () => alphabet[crypto.randomInt(alphabet.length)]).join('');
  } while (rooms.has(code));
  return code;
}

function makeRoom(hostName) {
  const code = makeCode();
  const room = {
    code,
    hostId: null,
    createdAt: Date.now(),
    members: [], // {id,name,avatar,connected,socketId,token}
    game: null,
    chat: [],
    voice: new Set(), // member ids currently in voice
  };
  rooms.set(code, room);
  return room;
}

function sanitizeName(name) {
  const s = String(name || '').trim().replace(/\s+/g, ' ');
  return s.slice(0, 12) || '玩家';
}

function roomLobby(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    started: !!(room.game && room.game.phase !== 'idle'),
    members: room.members.map((m) => ({
      id: m.id,
      name: m.name,
      avatar: m.avatar,
      connected: m.connected,
      isHost: m.id === room.hostId,
    })),
    chat: room.chat.slice(-50),
    voice: [...room.voice],
  };
}

function broadcastRoom(room) {
  const lobby = roomLobby(room);
  for (const m of room.members) {
    if (!m.socketId) continue;
    const sock = io.sockets.sockets.get(m.socketId);
    if (!sock) continue;
    sock.emit('room', lobby);
    if (room.game) sock.emit('state', room.game.viewFor(m.id));
  }
}

function pushChat(room, from, text) {
  const msg = {
    id: crypto.randomUUID(),
    fromId: from ? from.id : null,
    from: from ? from.name : '系统',
    text: String(text).slice(0, 200),
    ts: Date.now(),
  };
  room.chat.push(msg);
  if (room.chat.length > 100) room.chat.shift();
  io.to(room.code).emit('chat', msg);
}

function findRoomBySocket(socket) {
  const code = socket.data.roomCode;
  if (!code) return null;
  return rooms.get(code) || null;
}

function meInRoom(socket) {
  const room = findRoomBySocket(socket);
  if (!room) return { room: null, me: null };
  const me = room.members.find((m) => m.id === socket.data.memberId) || null;
  return { room, me };
}

function systemSay(room, text) {
  pushChat(room, null, text);
}

io.on('connection', (socket) => {
  socket.on('join', ({ code, name, memberId, avatar } = {}, ack) => {
    let room = code ? rooms.get(String(code).toUpperCase()) : null;
    if (code && !room) return ack && ack({ ok: false, error: '房间不存在' });

    if (!room) {
      room = makeRoom();
    }

    let me = memberId ? room.members.find((m) => m.id === memberId) : null;
    if (!me) {
      if (room.game && room.game.phase !== 'idle') {
        return ack && ack({ ok: false, error: '游戏已开始，无法加入' });
      }
      if (room.members.length >= MAX_PLAYERS) return ack && ack({ ok: false, error: '房间已满（最多 4 人）' });
      me = {
        id: crypto.randomUUID(),
        name: sanitizeName(name),
        avatar: avatar || null,
        connected: true,
        socketId: socket.id,
        token: null,
      };
      room.members.push(me);
      if (!room.hostId) room.hostId = me.id;
    } else {
      me.connected = true;
      me.socketId = socket.id;
      if (name) me.name = sanitizeName(name);
    }

    socket.data.roomCode = room.code;
    socket.data.memberId = me.id;
    socket.join(room.code);

    if (room.game) {
      const gp = room.game.player(me.id);
      if (gp) gp.connected = true;
    }

    console.log('[join]', room.code, me.name, me.id.slice(0, 8), '->', room.members.length, 'members');
    systemSay(room, `${me.name} 加入了房间`);
    broadcastRoom(room);
    ack &&
      ack({
        ok: true,
        code: room.code,
        memberId: me.id,
        lobby: roomLobby(room),
        state: room.game ? room.game.viewFor(me.id) : null,
      });
  });

  socket.on('leave', () => {
    const { room, me } = meInRoom(socket);
    if (!room || !me) return;
    console.log('[leave]', room.code, me.name, socket.id);
    if (room.game && room.game.phase !== 'idle' && room.game.phase !== 'gameOver') {
      me.connected = false;
      const gp = room.game.player(me.id);
      if (gp) gp.connected = false;
      systemSay(room, `${me.name} 离开了（可重连）`);
    } else {
      room.members = room.members.filter((m) => m.id !== me.id);
      room.voice.delete(me.id);
      systemSay(room, `${me.name} 离开了房间`);
      if (room.hostId === me.id) room.hostId = room.members[0] ? room.members[0].id : null;
      if (room.members.length === 0) rooms.delete(room.code);
    }
    broadcastRoom(room);
    socket.leave(room.code);
    socket.data.roomCode = null;
    socket.data.memberId = null;
  });

  socket.on('start', () => {
    const { room, me } = meInRoom(socket);
    if (!room || !me) return;
    if (room.hostId !== me.id) return socket.emit('toast', { type: 'error', text: '只有房主可以开始游戏' });
    if (room.game && room.game.phase !== 'idle') return;
    if (room.members.length < MIN_PLAYERS) return socket.emit('toast', { type: 'error', text: `至少 ${MIN_PLAYERS} 人才能开始` });
    if (room.members.some((m) => !m.connected)) return socket.emit('toast', { type: 'error', text: '有玩家掉线，请等待重连' });

    room.game = new CaboGame({
      roomCode: room.code,
      players: room.members.map((m) => ({ id: m.id, name: m.name })),
    });
    room.game.startRound();
    broadcastRoom(room);
  });

  socket.on('peek', ({ indices } = {}) => {
    const { room, me } = meInRoom(socket);
    if (!room || !me || !room.game) return;
    const res = room.game.peek(me.id, indices);
    handleResult(room, me, res);
  });

  socket.on('draw', () => {
    const { room, me } = meInRoom(socket);
    if (!room || !me || !room.game) return;
    const res = room.game.draw(me.id);
    if (res.ok) {
      const s = io.sockets.sockets.get(socket.id);
      if (s) s.emit('private-card', { v: res.privateDraw.card.v, source: 'deck' });
    }
    handleResult(room, me, res);
  });

  socket.on('discardDrawn', () => {
    const { room, me } = meInRoom(socket);
    if (!room || !me || !room.game) return;
    handleResult(room, me, room.game.discardDrawn(me.id));
  });

  socket.on('replaceDrawn', ({ index } = {}) => {
    const { room, me } = meInRoom(socket);
    if (!room || !me || !room.game) return;
    handleResult(room, me, room.game.replaceDrawn(me.id, index));
  });

  socket.on('skill', (payload) => {
    const { room, me } = meInRoom(socket);
    if (!room || !me || !room.game) return;
    handleResult(room, me, room.game.useSkill(me.id, payload));
  });

  socket.on('takeDiscard', ({ indices } = {}) => {
    const { room, me } = meInRoom(socket);
    if (!room || !me || !room.game) return;
    const res = room.game.takeDiscard(me.id, indices);
    handleResult(room, me, res);
  });

  socket.on('callCabo', () => {
    const { room, me } = meInRoom(socket);
    if (!room || !me || !room.game) return;
    handleResult(room, me, room.game.callCabo(me.id));
  });

  socket.on('nextRound', () => {
    const { room, me } = meInRoom(socket);
    if (!room || !me || !room.game) return;
    if (room.hostId !== me.id) return socket.emit('toast', { type: 'error', text: '只有房主可以开始下一轮' });
    if (room.game.phase === 'gameOver') {
      const g = room.game;
      const members = room.members.map((m) => ({ id: m.id, name: m.name }));
      room.game = new CaboGame({ roomCode: room.code, players: members });
      room.game.startRound();
    } else {
      handleResult(room, me, room.game.nextRound());
    }
    broadcastRoom(room);
  });

  socket.on('chat', ({ text } = {}) => {
    const { room, me } = meInRoom(socket);
    if (!room || !me || !text) return;
    pushChat(room, me, text);
  });

  /* ----------------------------------------------------------- 语音信令 */

  socket.on('voice:join', () => {
    const { room, me } = meInRoom(socket);
    if (!room || !me) return;
    const peers = [...room.voice].filter((id) => id !== me.id);
    room.voice.add(me.id);
    socket.emit('voice:peers', { peers });
    socket.to(room.code).emit('voice:peer-joined', { id: me.id, name: me.name });
    broadcastRoom(room);
  });

  socket.on('voice:signal', ({ to, data } = {}) => {
    const { room, me } = meInRoom(socket);
    if (!room || !me || !to) return;
    const target = room.members.find((m) => m.id === to);
    if (!target || !target.socketId) return;
    io.to(target.socketId).emit('voice:signal', { from: me.id, name: me.name, data });
  });

  socket.on('voice:state', ({ muted, speaking } = {}) => {
    const { room, me } = meInRoom(socket);
    if (!room || !me) return;
    socket.to(room.code).emit('voice:state', { id: me.id, muted: !!muted, speaking: !!speaking });
  });

  socket.on('voice:leave', () => {
    const { room, me } = meInRoom(socket);
    if (!room || !me) return;
    room.voice.delete(me.id);
    socket.to(room.code).emit('voice:peer-left', { id: me.id });
    broadcastRoom(room);
  });

  socket.on('disconnect', (reason) => {
    console.log('[disconnect]', socket.id, reason);
    const { room, me } = meInRoom(socket);
    if (!room || !me) return;
    if (me.socketId && me.socketId !== socket.id) return; // 已被新连接接管
    me.connected = false;
    me.socketId = null;
    const gp = room.game ? room.game.player(me.id) : null;
    if (gp) gp.connected = false;
    room.voice.delete(me.id);
    socket.to(room.code).emit('voice:peer-left', { id: me.id });
    systemSay(room, `${me.name} 断线了（60 秒内可重连）`);
    broadcastRoom(room);

    // 宽限期：60 秒内回来就恢复原座位；未开局且仍未回来则移出房间
    setTimeout(() => {
      const cur = rooms.get(room.code);
      if (!cur) return;
      const m = cur.members.find((x) => x.id === me.id);
      if (!m || m.connected) return;
      const inGame = cur.game && cur.game.phase !== 'idle' && cur.game.phase !== 'gameOver';
      if (inGame && cur.members.some((x) => x.connected)) return; // 对局中保留座位
      cur.members = cur.members.filter((x) => x.id !== me.id);
      if (cur.hostId === me.id) cur.hostId = cur.members[0] ? cur.members[0].id : null;
      if (cur.members.length === 0) {
        rooms.delete(cur.code);
        return;
      }
      systemSay(cur, `${me.name} 已离开房间`);
      broadcastRoom(cur);
    }, 60000);
  });
});

function handleResult(room, me, res) {
  if (!res) return;
  const sock = me.socketId ? io.sockets.sockets.get(me.socketId) : null;
  if (!res.ok) {
    if (sock) sock.emit('toast', { type: 'error', text: res.error });
    return;
  }
  if (Array.isArray(res.reveals) && sock) {
    for (const r of res.reveals) sock.emit('reveal', { cards: r.cards, ownerId: r.ownerId || me.id });
  }
  broadcastRoom(room);
}

server.listen(PORT, HOST, () => {
  const scheme = process.env.SSL_KEY && process.env.SSL_CERT ? 'https' : 'http';
  console.log(`\n  🃏 CABO 卡波 · 在线对战  ${scheme}://localhost:${PORT}\n`);
});
