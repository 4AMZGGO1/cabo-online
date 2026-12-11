/**
 * WebRTC 语音聊天（全网状 mesh，最多 4 人）
 * 信令走 socket.io：
 *   voice:join / voice:peers / voice:peer-joined / voice:signal / voice:peer-left / voice:state
 */
(function () {
  'use strict';

  const ICE = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:global.stun.twilio.com:3478' },
    ],
    iceCandidatePoolSize: 4,
  };

  class VoiceChat {
    constructor(socket) {
      this.socket = socket;
      this.pcs = new Map(); // peerId -> RTCPeerConnection
      this.streams = new Map(); // peerId -> MediaStream
      this.audioEls = new Map(); // peerId -> HTMLAudioElement
      this.levels = new Map(); // peerId -> {analyser, data, speaking}
      this.localStream = null;
      this.active = false;
      this.muted = false;
      this.audioCtx = null;
      this.rafId = null;
      this.onPeers = () => {};
      this.onSpeaking = () => {};
      this.onState = () => {};
      this.onError = () => {};
      this._bind();
    }

    _bind() {
      const s = this.socket;
      s.on('voice:peers', async ({ peers }) => {
        for (const id of peers) await this._offer(id);
        this._emitPeers();
      });
      s.on('voice:peer-joined', () => this._emitPeers());
      s.on('voice:signal', async ({ from, data }) => {
        if (!data) return;
        try {
          if (data.sdp && data.sdp.type === 'offer') {
            await this._answer(from, data.sdp);
          } else if (data.sdp && data.sdp.type === 'answer') {
            const pc = this.pcs.get(from);
            if (pc && pc.signalingState !== 'stable') await pc.setRemoteDescription(data.sdp);
          } else if (data.candidate) {
            const pc = this.pcs.get(from);
            if (pc && pc.remoteDescription) await pc.addIceCandidate(data.candidate).catch(() => {});
            else this._pendingCandidates = this._pendingCandidates || new Map();
          }
        } catch (e) {
          console.warn('[voice] signal error', e);
        }
      });
      s.on('voice:peer-left', ({ id }) => this._dropPeer(id));
      s.on('voice:state', ({ id, muted }) => {
        this.onState({ id, muted });
      });
    }

    _emitPeers() {
      this.onPeers([...this.pcs.keys()]);
    }

    async _ensureContext() {
      if (!this.audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        this.audioCtx = new Ctx();
      }
      if (this.audioCtx.state === 'suspended') await this.audioCtx.resume();
      return this.audioCtx;
    }

    async start() {
      if (this.active) return true;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        this.onError('当前环境不支持麦克风（请用 localhost 或 HTTPS 访问）');
        return false;
      }
      try {
        const req = navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false,
        });
        const timeout = new Promise((_, reject) =>
          setTimeout(() => reject(Object.assign(new Error('麦克风授权超时'), { name: 'TimeoutError' })), 12000)
        );
        this.localStream = await Promise.race([req, timeout]);
        this.active = true;
        this.muted = false;
        this._monitorLocal();
        this.socket.emit('voice:join');
        this.socket.emit('voice:state', { muted: false });
        return true;
      } catch (e) {
        const map = {
          NotAllowedError: '请允许浏览器麦克风权限',
          NotFoundError: '未检测到麦克风设备',
          NotReadableError: '麦克风被其他程序占用',
          TimeoutError: '麦克风授权超时，请检查浏览器地址栏的权限提示',
          SecurityError: '需要 localhost 或 HTTPS 才能使用麦克风',
        };
        this.onError('语音开启失败：' + (map[e && e.name] || (e && e.message) || '未知错误'));
        return false;
      }
    }

    stop() {
      this.active = false;
      this.socket.emit('voice:leave');
      for (const id of [...this.pcs.keys()]) this._dropPeer(id);
      if (this.localStream) {
        this.localStream.getTracks().forEach((t) => t.stop());
        this.localStream = null;
      }
      if (this.rafId) cancelAnimationFrame(this.rafId);
      this.rafId = null;
      this._emitPeers();
    }

    toggleMute() {
      if (!this.localStream) return this.muted;
      this.muted = !this.muted;
      this.localStream.getAudioTracks().forEach((t) => (t.enabled = !this.muted));
      this.socket.emit('voice:state', { muted: this.muted });
      return this.muted;
    }

    _pc(peerId) {
      let pc = this.pcs.get(peerId);
      if (pc) return pc;
      pc = new RTCPeerConnection(ICE);
      this.pcs.set(peerId, pc);

      if (this.localStream) {
        this.localStream.getTracks().forEach((t) => pc.addTrack(t, this.localStream));
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate) this.socket.emit('voice:signal', { to: peerId, data: { candidate: ev.candidate } });
      };
      pc.ontrack = (ev) => {
        const [stream] = ev.streams;
        this.streams.set(peerId, stream);
        let el = this.audioEls.get(peerId);
        if (!el) {
          el = document.createElement('audio');
          el.autoplay = true;
          el.playsInline = true;
          el.setAttribute('data-peer', peerId);
          el.style.display = 'none';
          document.body.appendChild(el);
          this.audioEls.set(peerId, el);
        }
        el.srcObject = stream;
        el.play().catch(() => {});
        this._monitorPeer(peerId, stream);
        this._emitPeers();
      };
      pc.onconnectionstatechange = () => {
        if (['failed', 'closed', 'disconnected'].includes(pc.connectionState)) {
          if (pc.connectionState !== 'disconnected') this._dropPeer(peerId);
        }
      };
      return pc;
    }

    async _offer(peerId) {
      try {
        const pc = this._pc(peerId);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        this.socket.emit('voice:signal', { to: peerId, data: { sdp: pc.localDescription } });
      } catch (e) {
        console.warn('[voice] offer failed', e);
      }
    }

    async _answer(peerId, sdp) {
      const pc = this._pc(peerId);
      await pc.setRemoteDescription(sdp);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.socket.emit('voice:signal', { to: peerId, data: { sdp: pc.localDescription } });
    }

    _dropPeer(peerId) {
      const pc = this.pcs.get(peerId);
      if (pc) {
        pc.onicecandidate = null;
        pc.ontrack = null;
        try { pc.close(); } catch (_) {}
        this.pcs.delete(peerId);
      }
      const el = this.audioEls.get(peerId);
      if (el) { el.srcObject = null; el.remove(); this.audioEls.delete(peerId); }
      this.streams.delete(peerId);
      this.levels.delete(peerId);
      this._emitPeers();
    }

    /* -------- 说话音量检测 -------- */
    async _monitorLocal() {
      if (!this.localStream) return;
      const ctx = await this._ensureContext();
      const src = ctx.createMediaStreamSource(this.localStream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      src.connect(analyser);
      this._localAnalyser = analyser;
      this._localData = new Uint8Array(analyser.frequencyBinCount);
      this._loop();
    }

    _monitorPeer(peerId, stream) {
      this._ensureContext().then((ctx) => {
        try {
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 512;
          src.connect(analyser);
          this.levels.set(peerId, { analyser, data: new Uint8Array(analyser.frequencyBinCount), speaking: false });
        } catch (_) {}
      });
    }

    _loop() {
      const rms = (analyser, data) => {
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        return Math.sqrt(sum / data.length);
      };
      const tick = () => {
        if (!this.active) return;
        if (this._localAnalyser && this._localData) {
          const level = rms(this._localAnalyser, this._localData);
          this.onSpeaking({ id: 'me', speaking: level > 0.035 && !this.muted });
        }
        for (const [id, st] of this.levels) {
          const level = rms(st.analyser, st.data);
          const speaking = level > 0.03;
          if (speaking !== st.speaking) {
            st.speaking = speaking;
            this.onSpeaking({ id, speaking });
          }
        }
        this.rafId = requestAnimationFrame(tick);
      };
      tick();
    }
  }

  window.VoiceChat = VoiceChat;
})();
