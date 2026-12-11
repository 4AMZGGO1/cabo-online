# 🃏 CABO 卡波 · 在线多人对战

2~4 人在线对战的轻策略记忆卡牌游戏，**服务端权威判分 + 视角隔离 + WebRTC 语音开黑**。
零构建、零前端框架，`npm start` 即玩。

![牌桌](https://img.shields.io/badge/players-2~4-e5b45b) ![node](https://img.shields.io/badge/node-%3E%3D18-3c873a) ![license](https://img.shields.io/badge/license-MIT-blue)

| 牌桌 | 结算 |
| --- | --- |
| ![牌桌](docs/03-table.png) | ![结算](docs/04-result.png) |

| 进入 | 房间 |
| --- | --- |
| ![进入](docs/01-join.png) | ![房间](docs/02-lobby.png) |

| 移动端牌桌 | 移动端战报抽屉 |
| --- | --- |
| ![移动牌桌](docs/05-mobile.png) | ![移动抽屉](docs/06-mobile-panel.png) |

---

## 快速开始

```bash
cd cabo
npm install
npm start          # http://localhost:3000
```

打开浏览器访问 <http://localhost:3000>，输入昵称 → **创建房间** → 把房间链接/房间号发给朋友。
（同一台机器想自己开 4 个座位：直接开 4 个**标签页**即可，每个标签页是独立玩家。）

| 环境变量 | 说明 | 默认 |
| --- | --- | --- |
| `PORT` | 监听端口 | `3000` |
| `HOST` | 监听地址 | `0.0.0.0` |
| `SSL_KEY` / `SSL_CERT` | 同时提供则启用 HTTPS | 关闭 |

```bash
# 局域网语音开黑（浏览器只在 localhost / HTTPS 下允许麦克风）
openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem -days 365 -subj "/CN=localhost"
SSL_KEY=key.pem SSL_CERT=cert.pem PORT=443 npm start
```

---

## 功能

- **完整规则**：摸牌堆抽牌 / 拿弃牌堆顶牌（1 换 1、1 换多削牌、换错惩罚）/ 喊 CABO
- **三大技能**：7·8 偷看、9·10 间谍、11·12 交换（明置弃掉后即时生效）
- **特殊规则**：神风特攻队（两张 12 + 两张 13 全场 +50）、满分 100 → 50 重置、平分看最后一轮
- **服务端权威**：所有判分、合法性校验、暗牌数值只存在服务端，客户端拿不到别人的牌
- **断线重连**：60 秒宽限期保留座位，刷新/切网/熄屏都能回座
- **实时语音**：WebRTC 全网状（mesh）点对点，Socket.IO 只做信令；带说话高亮与静音
- **房间聊天 / 战报 / 实时积分榜**
- **响应式**：桌面三栏牌桌，移动端底部抽屉面板

---

## 项目结构

```
cabo/
├── server/
│   ├── engine.js      # CABO 规则引擎（纯逻辑、无 socket 依赖、可单测）
│   └── index.js       # Express + Socket.IO：房间、视角广播、语音信令
├── public/
│   ├── index.html     # 单页结构（进入 / 房间 / 牌桌 / 结算 / 规则）
│   ├── style.css      # 设计系统、牌面翻转、响应式
│   ├── app.js         # 交互状态机（选牌 / 替换 / 交换 / 技能目标）
│   └── voice.js       # WebRTC mesh 语音 + 说话音量检测
└── test/
    ├── engine.test.js # 20 个规则单测（含整局随机模拟）
    └── e2e.js         # 3 客户端真实 socket 全链路
```

### 设计要点

- **规则引擎与传输解耦**：`engine.js` 只收 `playerId + 参数`，返回 `{ok, error?, reveals?}`
  ｜ `viewFor(playerId)` 生成该玩家视角的 state，暗牌 `v` 恒为 `null`。
- **视角隔离**：服务端按人广播，`peek`/`spy` 的揭示内容只发给发起者。
- **回合状态机**：`peek → play →(CABO) 最后行动队列 → reveal → roundOver/gameOver`。
- **削牌实现**：选中多张时校验数值全等；成功则把顶牌落回最小下标位置、其余进弃牌堆；
  失败则原牌翻面明置，顶牌变额外手牌（≥3 张再盲抽 1 张），并保持明置。

### 规则实现约定

- 牌组按构成共 **54 张**（0 两张 + 1~13 各四张）——原文写「52 张」，但构成相加为 54，以构成为准。
- 「摸牌堆抽牌 → 替换手牌」固定替换 **1 张**；「1 换多」只用于**弃牌堆交换**（避免用报错反推自己暗牌）。

---

## 通信协议（Socket.IO）

| 事件 | 方向 | 说明 |
| --- | --- | --- |
| `join` | C→S | `{code?, name, memberId?}` → ack `{ok, code, memberId, lobby, state}` |
| `start` | C→S | 房主开始（≥2 人且全员在线） |
| `peek` | C→S | `{indices:[a,b]}` 开局查看 2 张 |
| `draw` | C→S | 摸牌堆抽牌 |
| `discardDrawn` / `replaceDrawn` | C→S | 弃掉 / `{index}` 替换 |
| `skill` | C→S | `{cardIndex}` \| `{targetPlayerId, cardIndex}` \| `{targetPlayerId, myCardIndex, targetCardIndex}` |
| `takeDiscard` | C→S | `{indices:[...]}` 拿弃牌堆顶牌 |
| `callCabo` / `nextRound` / `chat` | C→S | 喊 CABO / 房主下一轮 / 聊天 |
| `room` `state` `reveal` `chat` `toast` | S→C | 房间、个人视角状态、私有揭示、聊天、提示 |
| `voice:join` `voice:signal` `voice:state` `voice:leave` | 双向 | WebRTC 语音信令与状态 |

---

## 测试

```bash
npm test          # 规则引擎单测（20 个用例 + 整局随机模拟）
npm run test:e2e  # 起服务后：3 客户端全链路（建房/查看/越位拒绝/弃牌/换牌/聊天/CABO/重连/语音信令）
```

服务端还提供 `GET /health`、`GET /debug/rooms` 便于本地排查。

---

## 已知限制

- 语音是 mesh 架构，4 人以内最合适；更多人要换 SFU（如 mediasoup/LiveKit）。
- 房间状态在内存中，进程重启即丢失（要持久化可接 Redis）。
- 未做观战与 AI 机器人。
