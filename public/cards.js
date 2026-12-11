/* =========================================================================
 * CABO 线下盒装实体卡牌 SVG 渲染引擎 (Bezier Games 2nd Edition 风格)
 * 0~13 全出血扁平几何童话插画 + 卡背 + 盒面主视觉
 * 纯扁平几何矢量（无全局 defs ID 冲突，任意缩放均清晰锐利）
 * ========================================================================= */
(function () {
  'use strict';

  const SKILL_META = {
    7:  { en: 'PEEK', zh: '偷看', bg: '#16354d', stroke: '#4fd1c5', text: '#8cf4e8', icon: 'eye' },
    8:  { en: 'PEEK', zh: '偷看', bg: '#16354d', stroke: '#4fd1c5', text: '#8cf4e8', icon: 'eye' },
    9:  { en: 'SPY',  zh: '间谍', bg: '#3e2348', stroke: '#f59e4b', text: '#ffd399', icon: 'spy' },
    10: { en: 'SPY',  zh: '间谍', bg: '#3e2348', stroke: '#f59e4b', text: '#ffd399', icon: 'spy' },
    11: { en: 'SWAP', zh: '交换', bg: '#2f1f54', stroke: '#c084fc', text: '#e9d5ff', icon: 'swap' },
    12: { en: 'SWAP', zh: '交换', bg: '#2f1f54', stroke: '#c084fc', text: '#e9d5ff', icon: 'swap' },
  };

  const CARD_TITLES = {
    0:  '卡波独角兽',
    1:  '城堡瓢虫',
    2:  '林间蝶影',
    3:  '星夜藤蔓',
    4:  '荧光蘑菇',
    5:  '星湖小舟',
    6:  '月下猫头鹰',
    7:  '密林窥探',
    8:  '秘匙偷看',
    9:  '长椅侦探',
    10: '塔楼间谍',
    11: '双狐交换',
    12: '星夜魔术',
    13: '赤焰巨龙',
  };

  /* 四角星光 helper */
  function star(cx, cy, r, fill) {
    fill = fill || '#f7f5eb';
    const ir = r * 0.28;
    const pts = [
      [cx, cy - r], [cx + ir, cy - ir],
      [cx + r, cy], [cx + ir, cy + ir],
      [cx, cy + r], [cx - ir, cy + ir],
      [cx - r, cy], [cx - ir, cy - ir],
    ].map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
    return `<polygon points="${pts}" fill="${fill}"/>`;
  }

  /* 招牌白色小精灵 helper（原版 2/3/盒面同款） */
  function spirit(x, y, s, flip) {
    const tr = `translate(${x},${y}) scale(${flip ? -s : s},${s})`;
    return `<g transform="${tr}">
      <path d="M-16,-14 L-12,-28 L-4,-17 L4,-17 L12,-28 L16,-14 C20,-4 18,14 11,22 C6,27 -6,27 -11,22 C-18,14 -20,-4 -16,-14 Z" fill="#f5f6fa"/>
      <path d="M-16,-14 C-18,-2 -17,12 -11,22 C-6,26 1,26 4,24 C-6,22 -11,11 -11,-12 Z" fill="#e1e4f0"/>
      <ellipse cx="-6.5" cy="-4" rx="2.4" ry="3.2" fill="#23254c"/>
      <ellipse cx="6.5" cy="-4" rx="2.4" ry="3.2" fill="#23254c"/>
      <circle cx="-5.8" cy="-5" r="0.9" fill="#ffffff"/>
      <circle cx="7.2" cy="-5" r="0.9" fill="#ffffff"/>
      <path d="M-3.5,3 Q0,8.5 3.5,3 Z" fill="#e46874"/>
      <path d="M-18,2 C-24,-2 -26,-8 -21,-11 C-18,-12 -14,-6 -14,-1 Z" fill="#f5f6fa"/>
      <path d="M18,2 C24,-2 26,-8 21,-11 C18,-12 14,-6 14,-1 Z" fill="#f5f6fa"/>
    </g>`;
  }

  /* 技能图标 */
  function skillIconSvg(kind, color) {
    if (kind === 'eye') {
      return `<path d="M-7,0 Q0,-6 7,0 Q0,6 -7,0 Z" fill="none" stroke="${color}" stroke-width="1.6"/>
              <circle cx="0" cy="0" r="2.2" fill="${color}"/>`;
    }
    if (kind === 'spy') {
      return `<circle cx="-3.5" cy="0" r="3" fill="none" stroke="${color}" stroke-width="1.5"/>
              <circle cx="3.5" cy="0" r="3" fill="none" stroke="${color}" stroke-width="1.5"/>
              <line x1="-0.5" y1="0" x2="0.5" y2="0" stroke="${color}" stroke-width="1.5"/>`;
    }
    return `<path d="M-6,-2.5 L4,-2.5 M1.5,-5 L4.5,-2.5 L1.5,0" fill="none" stroke="${color}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M6,2.5 L-4,2.5 M-1.5,0 L-4.5,2.5 L-1.5,5" fill="none" stroke="${color}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`;
  }

  /* 技能横幅（7~12 专属，齐左下布局，与右下倒立数字零重叠） */
  function skillRibbon(v, compact) {
    const m = SKILL_META[v];
    if (!m) return '';
    if (compact) {
      return `<g transform="translate(10,163)">
        <rect x="0" y="0" width="66" height="22" rx="11" fill="${m.bg}" fill-opacity="0.93" stroke="${m.stroke}" stroke-width="1.6"/>
        <text x="33" y="15" text-anchor="middle" fill="${m.text}" font-size="11.5" font-weight="800" font-family="'Fredoka','Nunito','PingFang SC',sans-serif" letter-spacing="1">${m.zh}</text>
      </g>`;
    }
    return `<g transform="translate(10,162)">
      <rect x="0" y="0" width="84" height="23" rx="11.5" fill="${m.bg}" fill-opacity="0.93" stroke="${m.stroke}" stroke-width="1.5"/>
      <g transform="translate(15,11.5)">${skillIconSvg(m.icon, m.stroke)}</g>
      <text x="51" y="15.5" text-anchor="middle" fill="${m.text}" font-size="10.5" font-weight="800" font-family="'Fredoka','Nunito','PingFang SC',sans-serif" letter-spacing="0.5">${m.en}·${m.zh}</text>
    </g>`;
  }

  /* 边角数字（对标实体盒装卡牌：左上正立 + 右下倒立） */
  function cornerIndices(v, compact) {
    const s = String(v);
    const fs = compact ? (s.length > 1 ? 26 : 30) : (s.length > 1 ? 22 : 25);
    const x = s.length > 1 ? 10 : 12;
    const y = compact ? 32 : 29;
    const strokeW = compact ? 5.5 : 4.8;
    const numAttrs = `font-family="'Fredoka','Nunito','Quicksand','PingFang SC',sans-serif" font-weight="800" font-size="${fs}" fill="#fffdf6" stroke="#181b3b" stroke-width="${strokeW}" paint-order="stroke" stroke-linejoin="round"`;
    return `
      <text x="${x}" y="${y}" ${numAttrs}>${s}</text>
      <g transform="rotate(180 70 98)">
        <text x="${x}" y="${y}" ${numAttrs}>${s}</text>
      </g>
    `;
  }

  /* =========================================================================
   * 0 ~ 13 每一张牌的专属插画层 (viewBox 0 0 140 196)
   * 0, 1, 2, 3 高度还原用户提供的实体照片！
   * ========================================================================= */
  function artworkFor(v) {
    switch (v) {
      /* 0: CABO 白色独角兽（还原实拍图左一 & 右一） */
      case 0:
        return `
          <rect width="140" height="196" fill="#1c234d"/>
          <!-- 星空点缀 -->
          ${star(108, 30, 7, '#f7f6ee')}
          ${star(86, 48, 4, '#a6b4f0')}
          ${star(28, 152, 5.5, '#f7f6ee')}
          <circle cx="118" cy="56" r="2.2" fill="#8898e0"/>
          <circle cx="48" cy="24" r="2" fill="#f7f6ee"/>
          <!-- 钴蓝魔法波浪与飘带 -->
          <path d="M-8,86 C26,64 62,74 96,58 C118,48 134,58 148,50 L148,136 C116,154 78,134 38,154 C14,166 -4,158 -8,148 Z" fill="#2758bc"/>
          <path d="M-8,108 C30,88 66,102 104,84 C122,76 136,80 148,74 L148,120 C114,134 78,116 40,134 C18,144 0,138 -8,130 Z" fill="#3b7ae6"/>
          <path d="M12,134 L34,126 M16,143 L38,136 M96,64 L118,57" stroke="#8fc0ff" stroke-width="3.2" stroke-linecap="round"/>
          <!-- 独角兽螺旋金白长角 -->
          <polygon points="34,42 54,68 44,76" fill="#eef1fc"/>
          <line x1="39" y1="50" x2="47" y2="57" stroke="#5385e6" stroke-width="2.2" stroke-linecap="round"/>
          <line x1="43" y1="59" x2="51" y2="66" stroke="#5385e6" stroke-width="2.2" stroke-linecap="round"/>
          <!-- 独角兽耳与鬃毛 -->
          <polygon points="62,56 76,48 73,68" fill="#d9ddf0"/>
          <polygon points="65,57 73,52 71,64" fill="#a2aee2"/>
          <path d="M74,64 C94,70 106,88 100,112 C95,128 84,132 76,126 C88,112 88,92 72,80 Z" fill="#4f8ef2"/>
          <path d="M84,78 C102,88 110,108 100,128 C94,138 82,142 74,138 C86,126 90,108 80,94 Z" fill="#88b8ff"/>
          <!-- 独角兽优雅白色颈部与头部 -->
          <path d="M40,198 C44,162 58,136 62,110 C54,108 38,108 26,101 C18,96 18,86 26,81 C36,75 48,71 58,64 C68,58 84,64 88,80 C93,102 96,136 112,198 Z" fill="#f7f7fc"/>
          <!-- 柔和阴影面 -->
          <path d="M62,110 C72,114 82,114 88,108 C92,134 98,164 112,198 L82,198 C74,166 68,136 62,110 Z" fill="#e2e5f3"/>
          <!-- 温柔眼睛与腮红 -->
          <path d="M48,84 Q53,80 58,84" fill="none" stroke="#263168" stroke-width="2.6" stroke-linecap="round"/>
          <ellipse cx="42" cy="94" rx="4.2" ry="2.6" fill="#f1b4c2" opacity="0.65"/>
          <circle cx="29" cy="89" r="1.6" fill="#7f8ec4"/>
          <!-- 前方飘浮星辉 -->
          ${star(26, 62, 4.5, '#ffe794')}
          ${star(106, 148, 5, '#ffffff')}
        `;

      /* 1: 阳光草坡、瓢虫与童话城堡（还原实拍图左二） */
      case 1:
        return `
          <rect width="140" height="196" fill="#202854"/>
          ${star(50, 26, 4.5, '#f7f6ee')}
          ${star(114, 22, 6, '#f7f6ee')}
          <circle cx="88" cy="18" r="2" fill="#9da7df"/>
          <!-- 远山剪影 -->
          <path d="M0,104 Q32,74 66,94 Q102,70 140,92 L140,126 L0,126 Z" fill="#32467c"/>
          <!-- 童话白色城堡（红珊瑚尖顶） -->
          <g transform="translate(52,36)">
            <!-- 左侧小塔 -->
            <rect x="6" y="34" width="16" height="36" fill="#e6e9f5"/>
            <polygon points="3,35 14,16 25,35" fill="#d95668"/>
            <rect x="11" y="45" width="5" height="9" rx="2.5" fill="#2b3668"/>
            <!-- 中央主塔 -->
            <rect x="24" y="20" width="24" height="52" fill="#f8f7f2"/>
            <polygon points="20,21 36,-4 52,21" fill="#e46676"/>
            <line x1="36" y1="-4" x2="36" y2="-12" stroke="#f8f7f2" stroke-width="1.8"/>
            <polygon points="36,-12 45,-9 36,-6" fill="#f2c94c"/>
            <rect x="32" y="32" width="8" height="12" rx="4" fill="#2b3668"/>
            <path d="M29,72 L29,56 Q36,48 43,56 L43,72 Z" fill="#3b4d82"/>
            <!-- 右侧小塔 -->
            <rect x="50" y="30" width="18" height="42" fill="#eceff7"/>
            <polygon points="47,31 59,12 71,31" fill="#d95668"/>
            <rect x="56" y="42" width="6" height="10" rx="3" fill="#2b3668"/>
          </g>
          <!-- 翡翠松树 -->
          <polygon points="18,108 32,72 46,108" fill="#2e8f6d"/>
          <polygon points="34,110 46,82 58,110" fill="#41ab7e"/>
          <polygon points="108,106 124,70 140,106" fill="#2c8465"/>
          <!-- 亮黄绿色弧形山坡 -->
          <path d="M-6,108 Q64,90 146,112 L146,198 L-6,198 Z" fill="#d0d938"/>
          <path d="M-6,126 Q72,110 146,134 L146,198 L-6,198 Z" fill="#b7c62e"/>
          <!-- 深灰石板小路 -->
          <path d="M26,198 C34,162 48,136 68,108 L80,108 C72,140 82,168 96,198 Z" fill="#2b3847"/>
          <path d="M40,198 C46,168 56,140 71,108 L75,108 C67,140 72,168 82,198 Z" fill="#39495c"/>
          <!-- 红色七星瓢虫 -->
          <g transform="translate(56,144) rotate(-14)">
            <ellipse cx="0" cy="-12" rx="7" ry="6" fill="#1d2236"/>
            <line x1="-3" y1="-16" x2="-7" y2="-22" stroke="#1d2236" stroke-width="1.8" stroke-linecap="round"/>
            <line x1="3" y1="-16" x2="7" y2="-22" stroke="#1d2236" stroke-width="1.8" stroke-linecap="round"/>
            <ellipse cx="0" cy="2" rx="14" ry="16" fill="#d9424b"/>
            <line x1="0" y1="-13" x2="0" y2="18" stroke="#1d2236" stroke-width="2"/>
            <circle cx="-6" cy="-3" r="2.6" fill="#1d2236"/>
            <circle cx="6" cy="-3" r="2.6" fill="#1d2236"/>
            <circle cx="-7" cy="7" r="2.4" fill="#1d2236"/>
            <circle cx="7" cy="7" r="2.4" fill="#1d2236"/>
            <circle cx="-3" cy="12" r="1.8" fill="#1d2236"/>
            <circle cx="3" cy="12" r="1.8" fill="#1d2236"/>
          </g>
        `;

      /* 2: 蓝绿秘境、漂浮白精灵与金橙蝴蝶（还原实拍图左三） */
      case 2:
        return `
          <rect width="140" height="196" fill="#1f3564"/>
          ${star(106, 22, 6, '#f8f7ef')}
          ${star(122, 42, 3.8, '#b8c7f5')}
          ${star(26, 56, 3.5, '#f8f7ef')}
          <!-- 青绿林间背景层次 -->
          <path d="M-8,68 Q40,48 84,66 Q118,80 148,60 L148,198 L-8,198 Z" fill="#2e6f6b"/>
          <path d="M-8,94 Q54,74 106,96 Q128,104 148,90 L148,198 L-8,198 Z" fill="#3f877e"/>
          <path d="M-8,142 Q64,126 148,148 L148,198 L-8,198 Z" fill="#4f998c"/>
          <!-- 金橙色帝王蝶 -->
          <g transform="translate(88,48) rotate(12)">
            <!-- 左翅 -->
            <path d="M-2,0 C-18,-22 -30,-8 -20,4 C-26,12 -14,22 -2,8 Z" fill="#ef8b2e"/>
            <path d="M-4,-2 C-14,-14 -22,-6 -16,2 Z" fill="#fbc54d"/>
            <!-- 右翅 -->
            <path d="M2,0 C18,-22 30,-8 20,4 C26,12 14,22 2,8 Z" fill="#ef8b2e"/>
            <path d="M4,-2 C14,-14 22,-6 16,2 Z" fill="#fbc54d"/>
            <!-- 翅纹与躯干 -->
            <ellipse cx="0" cy="4" rx="2.5" ry="11" fill="#21223d"/>
            <path d="M-1,-6 Q-5,-13 -8,-14 M1,-6 Q5,-13 8,-14" fill="none" stroke="#21223d" stroke-width="1.5" stroke-linecap="round"/>
          </g>
          <!-- 漂浮尾迹 -->
          <path d="M58,154 L58,176 M66,158 L66,184 M74,154 L74,174" stroke="#b9dfd8" stroke-width="3" stroke-linecap="round" opacity="0.65"/>
          <!-- 招牌白色小精灵 -->
          ${spirit(66, 118, 1.45, false)}
        `;

      /* 3: 星空夜幕、浮空精灵与几何螺旋翠绿藤蔓（还原实拍图左四） */
      case 3:
        return `
          <rect width="140" height="196" fill="#222854"/>
          ${star(110, 26, 7, '#f8f7ef')}
          ${star(88, 42, 3.8, '#a6b1e8')}
          ${star(32, 68, 4.5, '#f8f7ef')}
          <circle cx="122" cy="52" r="2.2" fill="#9ea8dc"/>
          <circle cx="52" cy="24" r="2" fill="#ffffff"/>
          <!-- 底部暗玫红/珊瑚几何地貌 -->
          <path d="M-4,154 Q52,136 144,160 L144,198 L-4,198 Z" fill="#8d5c6c"/>
          <path d="M-4,172 Q70,158 144,178 L144,198 L-4,198 Z" fill="#b8767d"/>
          <!-- 几何方螺旋翠绿藤蔓（还原实体图核心元素） -->
          <path d="M48,198 L48,118 L24,118 L24,136 L36,136 L36,128" fill="none" stroke="#3aa875" stroke-width="10" stroke-linecap="square" stroke-linejoin="miter"/>
          <path d="M90,198 L90,94 L118,94 L118,118 L104,118 L104,106" fill="none" stroke="#4cc088" stroke-width="11" stroke-linecap="square" stroke-linejoin="miter"/>
          <path d="M68,198 L68,144 L54,144 L54,158" fill="none" stroke="#2e8a62" stroke-width="8" stroke-linecap="square"/>
          <!-- 藤蔓亮色高光 -->
          <rect x="87" y="92" width="5" height="60" fill="#77d8a7" opacity="0.45"/>
          <rect x="45" y="116" width="4" height="50" fill="#77d8a7" opacity="0.35"/>
          <!-- 上方漂浮小精灵 -->
          ${spirit(66, 66, 1.05, true)}
        `;

      /* 4: 荧光红菇与林间萤火 */
      case 4:
        return `
          <rect width="140" height="196" fill="#1b264e"/>
          ${star(106, 26, 6, '#f8f6e8')}
          ${star(38, 42, 4, '#95d6c5')}
          <!-- 远景深青森林 -->
          <ellipse cx="24" cy="116" rx="44" ry="36" fill="#21555c"/>
          <ellipse cx="118" cy="122" rx="48" ry="40" fill="#1e4d57"/>
          <path d="M-6,144 Q70,124 146,148 L146,198 L-6,198 Z" fill="#296e66"/>
          <path d="M-6,166 Q72,150 146,170 L146,198 L-6,198 Z" fill="#3a8a78"/>
          <!-- 左侧小蘑菇 -->
          <rect x="26" y="138" width="14" height="32" rx="6" fill="#efe9d8"/>
          <path d="M12,142 C12,118 54,118 54,142 Z" fill="#e05a68"/>
          <circle cx="24" cy="130" r="3.5" fill="#fff7ea"/>
          <circle cx="38" cy="127" r="4" fill="#fff7ea"/>
          <circle cx="44" cy="136" r="2.6" fill="#fff7ea"/>
          <!-- 中央大荧光蘑菇 -->
          <path d="M68,176 C68,142 74,114 82,110 L96,110 C102,126 102,152 104,176 Z" fill="#f7f2e3"/>
          <path d="M44,116 C44,72 132,72 132,116 C116,124 60,124 44,116 Z" fill="#df5364"/>
          <path d="M52,115 C64,121 112,121 124,115 C110,108 66,108 52,115 Z" fill="#f0c88d"/>
          <circle cx="68" cy="94" r="6" fill="#fff7ea"/>
          <circle cx="96" cy="88" r="7.5" fill="#fff7ea"/>
          <circle cx="114" cy="103" r="4.5" fill="#fff7ea"/>
          <circle cx="80" cy="105" r="4" fill="#fff7ea"/>
          <!-- 萤火虫暖光 -->
          <circle cx="44" cy="72" r="8" fill="#f9d860" opacity="0.22"/>
          <circle cx="44" cy="72" r="3.2" fill="#ffe680"/>
          <circle cx="116" cy="64" r="7" fill="#f9d860" opacity="0.24"/>
          <circle cx="116" cy="64" r="2.8" fill="#ffe680"/>
          <circle cx="24" cy="96" r="2.4" fill="#ffe680"/>
          <!-- 小精灵躲在蘑菇旁 -->
          ${spirit(52, 160, 0.72, false)}
        `;

      /* 5: 星月湖畔与橘红小舟 */
      case 5:
        return `
          <rect width="140" height="196" fill="#1a244f"/>
          ${star(44, 30, 5, '#fff9e6')}
          ${star(114, 46, 4.5, '#a8bcf5')}
          <!-- 弯月 -->
          <path d="M98,24 A22,22 0 1,0 116,58 A17,17 0 1,1 98,24 Z" fill="#f6f0d8"/>
          <!-- 远岸山影 -->
          <path d="M-4,104 Q32,80 68,98 Q106,76 144,100 L144,114 L-4,114 Z" fill="#293a75"/>
          <!-- 钴蓝星夜湖面 -->
          <rect x="0" y="106" width="140" height="90" fill="#244f9e"/>
          <rect x="0" y="128" width="140" height="68" fill="#1e4287"/>
          <!-- 月光水波倒影 -->
          <rect x="80" y="114" width="32" height="3.5" rx="2" fill="#f6f0d8" opacity="0.5"/>
          <rect x="88" y="123" width="20" height="3" rx="1.5" fill="#f6f0d8" opacity="0.4"/>
          <rect x="18" y="158" width="34" height="3.5" rx="2" fill="#6398f0" opacity="0.45"/>
          <rect x="76" y="168" width="42" height="3.5" rx="2" fill="#6398f0" opacity="0.38"/>
          <!-- 荷叶 -->
          <ellipse cx="26" cy="140" rx="15" ry="6" fill="#329472"/>
          <ellipse cx="116" cy="148" rx="14" ry="5.5" fill="#329472"/>
          <!-- 橘红帆船小舟 -->
          <g transform="translate(68,124)">
            <line x1="0" y1="-48" x2="0" y2="2" stroke="#f5efe0" stroke-width="2.6"/>
            <polygon points="2,-46 32,-12 2,-10" fill="#f5f1e4"/>
            <polygon points="-2,-38 -22,-12 -2,-10" fill="#d6dcf0"/>
            <path d="M-34,0 L34,0 L24,18 L-24,18 Z" fill="#df703c"/>
            <path d="M-30,6 L30,6 L24,18 L-24,18 Z" fill="#ba5428"/>
            <!-- 船头小灯笼 -->
            <circle cx="-30" cy="-8" r="7" fill="#ffd966" opacity="0.3"/>
            <circle cx="-30" cy="-8" r="3.4" fill="#ffe17d"/>
          </g>
        `;

      /* 6: 圆月松枝与守夜猫头鹰 */
      case 6:
        return `
          <rect width="140" height="196" fill="#212550"/>
          ${star(26, 46, 5, '#f7f5e8')}
          ${star(114, 34, 5.5, '#f7f5e8')}
          ${star(118, 124, 4, '#a2ade8')}
          <!-- 大圆月 -->
          <circle cx="72" cy="78" r="42" fill="#f3efe0"/>
          <circle cx="88" cy="64" r="9" fill="#e1decf"/>
          <circle cx="56" cy="90" r="6" fill="#e1decf"/>
          <!-- 松树枝桠 -->
          <path d="M-6,134 Q68,120 146,144 L146,154 Q68,130 -6,144 Z" fill="#5d424b"/>
          <polygon points="10,148 28,118 46,148" fill="#2f8f6d"/>
          <polygon points="94,154 114,122 134,154" fill="#2f8f6d"/>
          <path d="M-6,162 Q70,146 146,166 L146,198 L-6,198 Z" fill="#23685c"/>
          <!-- 几何猫头鹰 -->
          <g transform="translate(70,104)">
            <!-- 尾巴 -->
            <polygon points="-10,24 10,24 0,44" fill="#6b70b0"/>
            <!-- 身体 -->
            <ellipse cx="0" cy="4" rx="26" ry="30" fill="#7c82c4"/>
            <ellipse cx="0" cy="10" rx="17" ry="20" fill="#f3efe2"/>
            <!-- 羽毛纹 -->
            <path d="M-8,8 Q-4,12 0,8 Q4,12 8,8" fill="none" stroke="#9aa0d6" stroke-width="2" stroke-linecap="round"/>
            <path d="M-6,17 Q0,21 6,17" fill="none" stroke="#9aa0d6" stroke-width="2" stroke-linecap="round"/>
            <!-- 翅膀 -->
            <path d="M-24,-4 C-32,8 -28,24 -16,26 C-18,12 -18,2 -24,-4 Z" fill="#5e63a3"/>
            <path d="M24,-4 C32,8 28,24 16,26 C18,12 18,2 24,-4 Z" fill="#5e63a3"/>
            <!-- 耳羽 -->
            <polygon points="-22,-18 -14,-34 -4,-22" fill="#5e63a3"/>
            <polygon points="22,-18 14,-34 4,-22" fill="#5e63a3"/>
            <!-- 炯炯大眼 -->
            <circle cx="-10" cy="-10" r="9.5" fill="#f9f7ef"/>
            <circle cx="10" cy="-10" r="9.5" fill="#f9f7ef"/>
            <circle cx="-10" cy="-10" r="5.5" fill="#f2b93b"/>
            <circle cx="10" cy="-10" r="5.5" fill="#f2b93b"/>
            <circle cx="-10" cy="-10" r="2.8" fill="#1b1f40"/>
            <circle cx="10" cy="-10" r="2.8" fill="#1b1f40"/>
            <polygon points="-4,-3 4,-3 0,4" fill="#e67e38"/>
            <!-- 爪子 -->
            <path d="M-10,31 L-10,36 M-6,31 L-6,36 M6,31 L6,36 M10,31 L10,36" stroke="#e67e38" stroke-width="2.4" stroke-linecap="round"/>
          </g>
        `;

      /* 7: PEEK 偷看 — 拨开翡翠密林偷瞄 */
      case 7:
        return `
          <rect width="140" height="196" fill="#163646"/>
          ${star(70, 26, 5.5, '#8ef0e3')}
          ${star(110, 44, 4, '#f7f5e8')}
          <!-- 中心微光洞口 -->
          <circle cx="70" cy="96" r="44" fill="#1d244d"/>
          <circle cx="70" cy="96" r="36" fill="#263266"/>
          <!-- 探出的小狐狸/探险者双眼 -->
          <g transform="translate(70,96)">
            <ellipse cx="-14" cy="-2" rx="10" ry="12" fill="#f7f6ee"/>
            <ellipse cx="14" cy="-2" rx="10" ry="12" fill="#f7f6ee"/>
            <circle cx="-12" cy="-2" r="5.5" fill="#299c8c"/>
            <circle cx="16" cy="-2" r="5.5" fill="#299c8c"/>
            <circle cx="-11" cy="-2" r="2.8" fill="#161a36"/>
            <circle cx="17" cy="-2" r="2.8" fill="#161a36"/>
            <circle cx="-13" cy="-5" r="1.8" fill="#ffffff"/>
            <circle cx="15" cy="-5" r="1.8" fill="#ffffff"/>
          </g>
          <!-- 四周几何翡翠树叶拨开 -->
          <path d="M-10,56 Q34,42 54,84 Q24,96 -10,104 Z" fill="#329c79"/>
          <path d="M150,56 Q106,42 86,84 Q116,96 150,104 Z" fill="#329c79"/>
          <path d="M-10,124 Q36,104 62,138 Q30,158 -10,164 Z" fill="#49ba8e"/>
          <path d="M150,124 Q104,104 78,138 Q110,158 150,164 Z" fill="#49ba8e"/>
          <path d="M10,196 Q44,146 70,150 Q96,146 130,196 Z" fill="#23755e"/>
          <!-- 亮绿点缀叶 -->
          <ellipse cx="22" cy="80" rx="14" ry="7" transform="rotate(-24 22 80)" fill="#b9cf3b"/>
          <ellipse cx="118" cy="80" rx="14" ry="7" transform="rotate(24 118 80)" fill="#b9cf3b"/>
        `;

      /* 8: PEEK 偷看 — 秘境锁孔与水晶眼 */
      case 8:
        return `
          <rect width="140" height="196" fill="#1c274d"/>
          ${star(106, 28, 6, '#88f0e4')}
          ${star(28, 62, 4.5, '#f7f5e8')}
          <!-- 神秘石门拱框 -->
          <path d="M20,196 L20,86 A50,50 0 0,1 120,86 L120,196 Z" fill="#2c3d73"/>
          <path d="M30,196 L30,88 A40,40 0 0,1 110,88 L110,196 Z" fill="#1e2a54"/>
          <!-- 发光青色魔法锁孔 -->
          <circle cx="70" cy="88" r="24" fill="#4fd1c5" opacity="0.22"/>
          <path d="M56,142 L62,102 A18,18 0 1,1 78,102 L84,142 Z" fill="#37b9ad"/>
          <path d="M60,138 L65,100 A14,14 0 1,1 75,100 L80,138 Z" fill="#a8f9f0"/>
          <!-- 锁孔中闪现的神秘眼睛/星芒 -->
          <ellipse cx="70" cy="88" rx="9" ry="6" fill="#1b264d"/>
          <circle cx="70" cy="88" r="3.4" fill="#ffe27a"/>
          ${star(70, 120, 5.5, '#1b264d')}
          <!-- 底部藤蔓装饰 -->
          <circle cx="32" cy="148" r="12" fill="#329375"/>
          <circle cx="108" cy="148" r="12" fill="#329375"/>
        `;

      /* 9: SPY 间谍 — 盒面同款橘色风衣大侦探！（高度还原盒面灵魂角色！） */
      case 9:
        return `
          <rect width="140" height="196" fill="#262854"/>
          ${star(106, 26, 6, '#f7f5e8')}
          ${star(34, 48, 4, '#f5a955')}
          <!-- 盒面同款绿荫棒棒糖树 -->
          <rect x="20" y="76" width="8" height="66" fill="#705158"/>
          <path d="M2,80 C2,54 46,54 46,80 Z" fill="#37a677"/>
          <rect x="110" y="88" width="7" height="54" fill="#705158"/>
          <path d="M94,92 C94,70 132,70 132,92 Z" fill="#4bbd8a"/>
          <!-- 公园草地与木长椅 -->
          <rect x="0" y="136" width="140" height="60" fill="#2d6e66"/>
          <rect x="12" y="116" width="116" height="10" rx="3" fill="#b4b7c9"/>
          <rect x="18" y="126" width="6" height="22" fill="#73768c"/>
          <rect x="116" y="126" width="6" height="22" fill="#73768c"/>
          <!-- 橘色风衣侦探（高度还原盒面造型） -->
          <g transform="translate(72,96)">
            <!-- 风衣下摆 -->
            <rect x="-24" y="4" width="48" height="44" rx="10" fill="#df6b35"/>
            <rect x="-24" y="24" width="48" height="6" fill="#a8431b"/>
            <rect x="-4" y="22" width="8" height="10" rx="2" fill="#f7c85c"/>
            <!-- 领子 -->
            <polygon points="-16,4 0,16 -4,4" fill="#b84d22"/>
            <polygon points="16,4 0,16 4,4" fill="#b84d22"/>
            <!-- 头与墨镜 -->
            <rect x="-15" y="-22" width="30" height="26" rx="8" fill="#f2b88b"/>
            <rect x="-15" y="-14" width="13" height="8" rx="2.5" fill="#1b1c36"/>
            <rect x="2" y="-14" width="13" height="8" rx="2.5" fill="#1b1c36"/>
            <rect x="-2" y="-12" width="4" height="2.5" fill="#1b1c36"/>
            <!-- 礼帽 -->
            <rect x="-23" y="-26" width="46" height="6" rx="3" fill="#c85a2a"/>
            <path d="M-15,-26 L-11,-42 L11,-42 L15,-26 Z" fill="#df6b35"/>
            <rect x="-13" y="-31" width="26" height="5" fill="#292a54"/>
            <!-- 手持放大镜 -->
            <circle cx="24" cy="4" r="11" fill="#8fd8f5" fill-opacity="0.72" stroke="#f7c85c" stroke-width="3.2"/>
            <line x1="16" y1="12" x2="10" y2="20" stroke="#7d4a26" stroke-width="4" stroke-linecap="round"/>
          </g>
        `;

      /* 10: SPY 间谍 — 星夜塔楼望远镜侦察兵 */
      case 10:
        return `
          <rect width="140" height="196" fill="#21234d"/>
          ${star(38, 36, 6, '#ffd275')}
          ${star(108, 30, 5, '#f7f5e8')}
          <!-- 远方圆月 -->
          <circle cx="102" cy="56" r="24" fill="#f5eed9" opacity="0.9"/>
          <!-- 塔楼城垛 -->
          <rect x="16" y="128" width="108" height="68" fill="#32376b"/>
          <rect x="16" y="114" width="22" height="16" fill="#404685"/>
          <rect x="58" y="114" width="24" height="16" fill="#404685"/>
          <rect x="102" y="114" width="22" height="16" fill="#404685"/>
          <!-- 侦察斗篷人剪影 -->
          <g transform="translate(58,108)">
            <path d="M-24,20 L-12,-28 L12,-28 L24,20 Z" fill="#e06d3b"/>
            <path d="M-24,20 L-6,-28 L0,20 Z" fill="#bf5428"/>
            <circle cx="0" cy="-34" r="13" fill="#f4c79d"/>
            <!-- 尖兜帽 -->
            <path d="M-15,-32 C-15,-52 6,-54 14,-34 L-15,-32 Z" fill="#374382"/>
            <!-- 黄铜长望远镜 -->
            <g transform="rotate(-18 6 -30)">
              <rect x="4" y="-35" width="44" height="10" rx="3" fill="#f2b84b"/>
              <rect x="34" y="-37" width="16" height="14" rx="3" fill="#d9942b"/>
              <rect x="18" y="-35" width="4" height="10" fill="#8f5c1a"/>
            </g>
          </g>
          <!-- 望远镜光线束 -->
          <polygon points="104,64 144,34 144,82" fill="#ffe082" opacity="0.16"/>
        `;

      /* 11: SWAP 交换 — 双灵星桥互换星光球 */
      case 11:
        return `
          <rect width="140" height="196" fill="#242052"/>
          ${star(70, 24, 6.5, '#e8d0ff')}
          ${star(114, 38, 4, '#f7f5e8')}
          <!-- 梦幻双弧交换轨迹 -->
          <path d="M36,78 Q70,42 104,78" fill="none" stroke="#c084fc" stroke-width="3.2" stroke-dasharray="6 4" stroke-linecap="round"/>
          <path d="M104,104 Q70,136 36,104" fill="none" stroke="#62d4c2" stroke-width="3.2" stroke-dasharray="6 4" stroke-linecap="round"/>
          <!-- 两颗互换的光球 -->
          <circle cx="70" cy="58" r="10" fill="#f6c453"/>
          <circle cx="70" cy="58" r="15" fill="#f6c453" opacity="0.22"/>
          <circle cx="70" cy="120" r="10" fill="#5fd9c7"/>
          <circle cx="70" cy="120" r="15" fill="#5fd9c7" opacity="0.22"/>
          <!-- 左侧白精灵 -->
          ${spirit(34, 94, 0.96, false)}
          <!-- 右侧橘红小狐灵 -->
          <g transform="translate(106,94) scale(-0.96,0.96)">
            <path d="M-16,-14 L-12,-28 L-4,-17 L4,-17 L12,-28 L16,-14 C20,-4 18,14 11,22 C6,27 -6,27 -11,22 C-18,14 -20,-4 -16,-14 Z" fill="#e87943"/>
            <ellipse cx="-6.5" cy="-4" rx="2.4" ry="3.2" fill="#23254c"/>
            <ellipse cx="6.5" cy="-4" rx="2.4" ry="3.2" fill="#23254c"/>
            <path d="M-5,4 Q0,9 5,4 Z" fill="#fff5e6"/>
          </g>
          <!-- 底部拱桥 -->
          <path d="M-6,154 Q70,130 146,154 L146,198 L-6,198 Z" fill="#3a2f70"/>
          <path d="M24,198 A46,32 0 0,1 116,198 Z" fill="#1d1a40"/>
        `;

      /* 12: SWAP 交换 — 星夜魔术师抛接卡牌 */
      case 12:
        return `
          <rect width="140" height="196" fill="#251d4d"/>
          ${star(108, 28, 5.5, '#f4c7ff')}
          ${star(32, 46, 4.5, '#ffe17d')}
          <!-- 魔法旋转星环 -->
          <ellipse cx="70" cy="84" rx="48" ry="26" transform="rotate(-14 70 84)" fill="none" stroke="#a67cf2" stroke-width="2.5" opacity="0.65"/>
          <ellipse cx="70" cy="84" rx="48" ry="26" transform="rotate(14 70 84)" fill="none" stroke="#5ed4c6" stroke-width="2.5" opacity="0.55"/>
          <!-- 两张悬浮翻转卡牌 -->
          <g transform="translate(36,68) rotate(-18)">
            <rect x="-12" y="-16" width="24" height="32" rx="4" fill="#f7f4e8" stroke="#c084fc" stroke-width="2"/>
            <circle cx="0" cy="0" r="6" fill="#e87943"/>
          </g>
          <g transform="translate(104,68) rotate(18)">
            <rect x="-12" y="-16" width="24" height="32" rx="4" fill="#3b458a" stroke="#62d4c2" stroke-width="2"/>
            ${star(0, 0, 5.5, '#f7f4e8')}
          </g>
          <!-- 魔术师帽与微笑 -->
          <g transform="translate(70,118)">
            <ellipse cx="0" cy="24" rx="34" ry="24" fill="#46378c"/>
            <polygon points="-24,12 24,12 0,34" fill="#e05d72"/>
            <circle cx="0" cy="-2" r="16" fill="#f5ede0"/>
            <circle cx="-6" cy="-4" r="2.2" fill="#23204d"/>
            <circle cx="6" cy="-4" r="2.2" fill="#23204d"/>
            <path d="M-4,4 Q0,8 4,4" fill="none" stroke="#23204d" stroke-width="2" stroke-linecap="round"/>
            <!-- 尖顶魔法帽 -->
            <ellipse cx="0" cy="-16" rx="24" ry="5" fill="#2e2466"/>
            <polygon points="-16,-16 16,-16 4,-50" fill="#5e45b0"/>
            ${star(2, -32, 4, '#ffe17d')}
          </g>
        `;

      /* 13: 赤焰山巅巨龙（最高惩罚分，也是神风特攻队核心！） */
      case 13:
      default:
        return `
          <rect width="140" height="196" fill="#26183b"/>
          ${star(106, 26, 5.5, '#ffb770')}
          ${star(38, 44, 4, '#ff7a8a')}
          <!-- 绯红落日/火山光晕 -->
          <circle cx="70" cy="76" r="46" fill="#d94658" opacity="0.28"/>
          <circle cx="70" cy="76" r="32" fill="#e65564" opacity="0.35"/>
          <!-- 锯齿暗紫山峰 -->
          <polygon points="-8,196 28,118 66,196" fill="#382254"/>
          <polygon points="74,196 112,114 148,196" fill="#382254"/>
          <polygon points="24,196 70,104 116,196" fill="#4a2b69"/>
          <!-- 几何赤焰巨龙 -->
          <g transform="translate(70,96)">
            <!-- 展开龙翼 -->
            <path d="M-12,-4 L-54,-30 L-44,10 L-26,4 L-36,24 L-10,16 Z" fill="#b83248"/>
            <path d="M12,-4 L54,-30 L44,10 L26,4 L36,24 L10,16 Z" fill="#b83248"/>
            <!-- 龙身 -->
            <ellipse cx="0" cy="24" rx="24" ry="30" fill="#dc4558"/>
            <ellipse cx="0" cy="28" rx="14" ry="22" fill="#f5b349"/>
            <line x1="-10" y1="20" x2="10" y2="20" stroke="#dc4558" stroke-width="2.2"/>
            <line x1="-11" y1="30" x2="11" y2="30" stroke="#dc4558" stroke-width="2.2"/>
            <line x1="-9" y1="40" x2="9" y2="40" stroke="#dc4558" stroke-width="2.2"/>
            <!-- 龙头与龙角 -->
            <polygon points="-16,-22 -24,-42 -6,-28" fill="#f7cf60"/>
            <polygon points="16,-22 24,-42 6,-28" fill="#f7cf60"/>
            <path d="M-20,-24 L20,-24 L16,4 L0,12 L-16,4 Z" fill="#e64d5e"/>
            <!-- 威严金眼 -->
            <polygon points="-13,-12 -4,-8 -11,-4" fill="#ffe169"/>
            <polygon points="13,-12 4,-8 11,-4" fill="#ffe169"/>
            <!-- 炽热火焰吐息 -->
            <path d="M-6,12 Q0,26 6,12 Q12,24 0,34 Q-12,24 -6,12 Z" fill="#ff9233"/>
            <path d="M-3,14 Q0,22 3,14 Q6,20 0,26 Q-6,20 -3,14 Z" fill="#ffe57f"/>
          </g>
          <!-- 漂浮火星 -->
          <circle cx="28" cy="138" r="2.6" fill="#ffcf5c"/>
          <circle cx="112" cy="142" r="2.6" fill="#ffcf5c"/>
          <circle cx="52" cy="166" r="2" fill="#ff8f52"/>
        `;
    }
  }

  /* =========================================================================
   * 实体卡面完整 SVG
   * ========================================================================= */
  function frontSvg(v, opts) {
    opts = opts || {};
    const compact = !!opts.compact;
    const val = Number(v);
    return `<svg class="cabo-svg" viewBox="0 0 140 196" xmlns="http://www.w3.org/2000/svg" aria-label="CABO ${val} ${CARD_TITLES[val] || ''}">
      ${artworkFor(val)}
      ${skillRibbon(val, compact)}
      ${cornerIndices(val, compact)}
      <rect x="1" y="1" width="138" height="194" rx="11" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="1.5"/>
    </svg>`;
  }

  /* =========================================================================
   * 实体卡背完整 SVG（深暮蓝星空 + 满月徽章 + 对称秘境装饰）
   * ========================================================================= */
  function backSvg() {
    return `<svg class="cabo-svg" viewBox="0 0 140 196" xmlns="http://www.w3.org/2000/svg" aria-label="CABO 卡背">
      <rect width="140" height="196" fill="#232550"/>
      <!-- 细密星夜几何底纹 -->
      <path d="M0,0 L140,196 M140,0 L0,196" stroke="#2f336b" stroke-width="1.2" opacity="0.55"/>
      <circle cx="70" cy="98" r="52" fill="#2a2d61" opacity="0.65"/>
      <!-- 双重天球边框 -->
      <rect x="8" y="8" width="124" height="180" rx="9" fill="none" stroke="#5b61a8" stroke-width="1.6"/>
      <rect x="13" y="13" width="114" height="170" rx="6" fill="none" stroke="#858cd4" stroke-width="0.9" stroke-dasharray="3 3" opacity="0.7"/>
      <!-- 四角星辰 -->
      ${star(24, 26, 4.5, '#d7dcf8')}
      ${star(116, 26, 4.5, '#d7dcf8')}
      ${star(24, 170, 4.5, '#d7dcf8')}
      ${star(116, 170, 4.5, '#d7dcf8')}
      <!-- 上下对称绿叶与星弧 -->
      <path d="M44,38 Q70,22 96,38" fill="none" stroke="#45b386" stroke-width="2.4" stroke-linecap="round"/>
      <circle cx="70" cy="27" r="3" fill="#f3c669"/>
      <path d="M44,158 Q70,174 96,158" fill="none" stroke="#45b386" stroke-width="2.4" stroke-linecap="round"/>
      <circle cx="70" cy="169" r="3" fill="#f3c669"/>
      <!-- 中央满月徽章 -->
      <circle cx="70" cy="98" r="34" fill="#1a1c3f" stroke="#7c83cc" stroke-width="1.6"/>
      <circle cx="70" cy="88" r="16" fill="#f4f0e2"/>
      <circle cx="76" cy="83" r="4" fill="#d8d5e6"/>
      <circle cx="64" cy="93" r="2.6" fill="#d8d5e6"/>
      <!-- 月下剪影与 CABO 铭文 -->
      <text x="70" y="119" text-anchor="middle" fill="#f4f0e2" font-size="14" font-weight="800" font-family="'Fredoka','Nunito','PingFang SC',sans-serif" letter-spacing="2.4">CABO</text>
      <!-- 边框微光 -->
      <rect x="1" y="1" width="138" height="194" rx="11" fill="none" stroke="rgba(255,255,255,0.2)" stroke-width="1.5"/>
    </svg>`;
  }

  /* =========================================================================
   * 实体盒装封面主视觉 SVG（精准还原用户照片左侧的 CABO 实体游戏盒）
   * ========================================================================= */
  function boxCoverSvg() {
    return `<svg class="cabo-box-svg" viewBox="0 0 220 300" xmlns="http://www.w3.org/2000/svg" aria-label="CABO 盒装封面">
      <rect width="220" height="300" fill="#272957"/>
      <!-- 顶栏副标题 -->
      <text x="110" y="27" text-anchor="middle" fill="#c7cce8" font-size="8.4" font-weight="700" font-family="'Fredoka','Nunito',sans-serif" letter-spacing="1.6">THE ELUSIVE UNICORN CARD GAME</text>
      <!-- 招牌 CABO 大字（O 为饱满圆月） -->
      <g transform="translate(0,4)">
        <text x="26" y="76" fill="#f5f2e6" font-size="52" font-weight="800" font-family="'Fredoka','Nunito',sans-serif" letter-spacing="1.5">CAB</text>
        <circle cx="163" cy="58" r="22" fill="#f5f2e6"/>
        <circle cx="171" cy="51" r="6" fill="#d8d6e3"/>
        <circle cx="155" cy="65" r="4" fill="#d8d6e3"/>
        <circle cx="167" cy="68" r="2.5" fill="#d8d6e3"/>
      </g>
      <!-- 星光 -->
      ${star(194, 108, 4.5, '#f5f2e6')}
      ${star(26, 102, 3.5, '#9ea5de')}
      <!-- 左侧公园双树 -->
      <rect x="48" y="128" width="11" height="84" fill="#70505b"/>
      <path d="M18,136 C18,104 90,104 90,136 Z" fill="#3da879"/>
      <circle cx="34" cy="134" r="9" fill="#52be8c"/>
      <circle cx="54" cy="134" r="10" fill="#52be8c"/>
      <circle cx="74" cy="134" r="9" fill="#52be8c"/>
      <rect x="20" y="164" width="7" height="46" fill="#634852"/>
      <path d="M4,168 C4,148 44,148 44,168 Z" fill="#328f6a"/>
      <!-- 远草坡 -->
      <path d="M0,210 Q110,196 220,212 L220,236 L0,236 Z" fill="#4f6c69"/>
      <rect x="0" y="218" width="220" height="22" fill="#9a8f7b"/>
      <!-- 公园长椅 -->
      <rect x="64" y="180" width="108" height="11" rx="3" fill="#d7d9e4"/>
      <rect x="64" y="195" width="108" height="10" rx="3" fill="#c3c6d6"/>
      <rect x="74" y="176" width="6" height="46" fill="#7d8099"/>
      <rect x="158" y="176" width="6" height="46" fill="#7d8099"/>
      <!-- 探头偷看的小白精灵 -->
      ${spirit(88, 186, 0.72, false)}
      <!-- 盒面橘色风衣侦探 -->
      <g transform="translate(136,162)">
        <rect x="-20" y="14" width="40" height="36" rx="8" fill="#dd6a35"/>
        <rect x="-20" y="30" width="40" height="5" fill="#a8431b"/>
        <rect x="-13" y="48" width="10" height="16" rx="3" fill="#9c4221"/>
        <rect x="3" y="48" width="10" height="16" rx="3" fill="#9c4221"/>
        <rect x="-13" y="-8" width="26" height="22" rx="7" fill="#f2ba8d"/>
        <rect x="-12" y="-2" width="10" height="6" rx="2" fill="#1c1d38"/>
        <rect x="2" y="-2" width="10" height="6" rx="2" fill="#1c1d38"/>
        <rect x="-19" y="-12" width="38" height="5" rx="2.5" fill="#c75728"/>
        <path d="M-13,-12 L-9,-25 L9,-25 L13,-12 Z" fill="#dd6a35"/>
        <rect x="-11" y="-16" width="22" height="4" fill="#272957"/>
      </g>
      <!-- 底部夜湖水波 -->
      <rect x="0" y="236" width="220" height="64" fill="#1c2748"/>
      <rect x="18" y="246" width="44" height="3" rx="1.5" fill="#3a528a"/>
      <rect x="130" y="250" width="60" height="3" rx="1.5" fill="#3a528a"/>
      <rect x="64" y="258" width="76" height="3" rx="1.5" fill="#2e4170"/>
      <!-- 底部落款 -->
      <text x="16" y="278" fill="#b7bddb" font-size="7.5" font-weight="600" font-family="'Fredoka','Nunito',sans-serif" letter-spacing="0.8">2~4 PLAYERS · ONLINE</text>
      <text x="16" y="289" fill="#8990ba" font-size="6.8" font-family="'Fredoka','Nunito',sans-serif" letter-spacing="0.6">MEMORY &amp; DEDUCTION</text>
      <!-- 右下角小独角兽剪影徽记 -->
      <g transform="translate(184,274) scale(0.55)">
        <circle cx="0" cy="0" r="22" fill="#2b3066"/>
        <path d="M-8,12 C-6,2 -2,-6 4,-12 L-6,-18 L8,-10 C12,-4 12,4 10,12 Z" fill="#f5f2e6"/>
        <circle cx="4" cy="-6" r="1.5" fill="#2b3066"/>
      </g>
      <rect x="1" y="1" width="218" height="298" rx="14" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="2"/>
    </svg>`;
  }

  /* 迷你卡牌徽章 SVG（结算界面手牌展示用） */
  function miniCardHtml(v) {
    const val = Number(v);
    return `<span class="mini-card" title="${val} · ${CARD_TITLES[val] || ''}">${frontSvg(val, { compact: true })}</span>`;
  }

  window.CABO_CARDS = {
    frontSvg,
    backSvg,
    boxCoverSvg,
    miniCardHtml,
    SKILL_META,
    CARD_TITLES,
  };
})();
