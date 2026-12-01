# 开发方案

> 技术选型、数据结构、里程碑、IAA 接入与合规。

---

## 1. 技术选型

### 1.1 推荐方案

| 项 | 选择 |
|---|---|
| 引擎 | Cocos Creator 3.8 |
| 语言 | TypeScript |
| 渲染 | 2D（UI 为主，无需 3D） |
| 平台 | 微信小游戏 |
| 数据 | JSON 配置 + 本地存档 |

**理由**：
- 卡牌游戏是重 UI、轻物理，Cocos 的 2D UI 和动画系统足够
- 小游戏适配成熟，构建产物直接可上传
- TypeScript 与现有技术栈一致
- 社区大，遇到问题容易查

### 1.2 备选方案

| 方案 | 适用场景 | 风险 |
|---|---|---|
| LayaAir | 更轻量，包体更小 | 生态弱，UI 编辑器不如 Cocos |
| 原生 Canvas + TS | 极致控制包体 | 动画、粒子、适配全部手写，开发慢 |
| Unity WebGL | 团队已有 Unity 经验 | 包体大，小游戏性能差，不推荐 |

---

## 2. 包体预算

微信小游戏主包上限 4MB，总分包 20MB。

| 项 | 预算 |
|---|---|
| 引擎运行时 | 1.2–1.6 MB |
| 代码 | 0.8 MB |
| 卡牌图集 | 0.8 MB |
| 敌人立绘 | 0.6 MB |
| 音效 | 0.5 MB |
| 字体 | 0.2 MB |
| 其他 | 0.3 MB |
| **合计** | **约 4.4 MB** |

**超标处理**：
1. 卡牌图集用 512×512 图集，按流派分 4 张
2. 敌人立绘用 256×256，压缩为 WebP
3. 音效统一 64kbps MP3
4. 非首屏资源放分包

---

## 3. 项目结构

```
assets/
├── scenes/
│   ├── Main.scene          主界面
│   ├── Battle.scene        战斗
│   ├── Reward.scene        三选一
│   └── Shop.scene          商店
├── scripts/
│   ├── core/
│   │   ├── GameManager.ts      全局状态
│   │   ├── EventBus.ts         事件总线
│   │   └── SaveManager.ts      存档
│   ├── battle/
│   │   ├── BattleManager.ts    战斗流程
│   │   ├── TurnController.ts   回合控制
│   │   ├── CardResolver.ts     卡牌效果结算
│   │   ├── EnemyAI.ts          敌人意图
│   │   └── DamageCalculator.ts 伤害计算
│   ├── economy/
│   │   ├── EconomyManager.ts   金币与利息
│   │   └── ShopManager.ts      商店
│   ├── data/
│   │   ├── CardData.ts         卡牌加载
│   │   ├── EnemyData.ts        敌人加载
│   │   └── ContractData.ts     契约
│   └── ui/
│       ├── HandView.ts         手牌槽
│       ├── EnemyView.ts        敌人显示
│       └── SettlementView.ts   结算页
├── config/
│   ├── cards.json
│   ├── enemies.json
│   └── contracts.json
└── art/
    ├── cards/
    ├── enemies/
    └── ui/
```

---

## 4. 核心数据结构

### 4.1 战斗状态

```typescript
interface BattleState {
  player: PlayerState;
  enemies: EnemyState[];
  deck: string[];
  hand: string[];
  discardPile: string[];
  energy: number;
  maxEnergy: number;
  slotCount: number;
  turn: number;
  phase: 'player' | 'enemy' | 'end';
}

interface PlayerState {
  hp: number;
  maxHp: number;
  block: number;
  buffs: Buff[];
}
```

### 4.2 效果结算

```typescript
interface EffectContext {
  source: string;
  target: 'self' | 'enemy' | 'all';
  battle: BattleState;
}

function resolveEffect(effect: CardEffect, ctx: EffectContext): void {
  switch (effect.kind) {
    case 'damage':
      dealDamage(ctx, effect.value);
      break;
    case 'block':
      gainBlock(ctx, effect.value);
      break;
    // ...
  }
}
```

### 4.3 存档

```typescript
interface SaveData {
  version: number;
  bestLayer: number;
  totalRuns: number;
  unlockedCards: string[];
  settings: { sound: boolean; music: boolean };
  lastPlayDate: string;
  dailyAdsWatched: number;
}
```

使用 `wx.setStorageSync('save', JSON.stringify(data))`，单条上限 1MB，足够。

---

## 5. 模块划分

| 模块 | 职责 | 依赖 |
|---|---|---|
| GameManager | 全局状态、场景切换 | 无 |
| BattleManager | 战斗流程、回合推进 | CardResolver、EnemyAI |
| CardResolver | 卡牌效果结算 | DamageCalculator |
| EnemyAI | 意图生成、行动执行 | 无 |
| EconomyManager | 金币、利息、契约 | 无 |
| ShopManager | 商店刷新、购买 | EconomyManager |
| SaveManager | 读写存档 | 无 |
| EventBus | 模块间解耦 | 无 |

**原则**：战斗逻辑与 UI 完全分离。BattleManager 只输出状态，UI 层订阅事件渲染。

---

## 6. 里程碑

### M1：可玩原型

目标：验证"槽位压力"是否有感觉。

- 10 张卡
- 3 个敌人
- 单层战斗，无经济
- 无美术，用色块和文字

**验收**：自己连续玩 10 局不腻，且能明确感到"手牌快满了"的紧张。

### M2：完整循环

目标：验证单局 20 分钟是否成立。

- 24 张卡
- 8 个敌人 + 2 个 BOSS
- 8 层结构 + 经济系统
- 三选一 + 商店
- 结算页

**验收**：完整跑通一局，中途不出现卡死或逻辑错误。

### M3：表现与变现

目标：验证留存和广告点位。

- UI 完整替换
- 卡牌飞出、伤害数字、震屏、音效
- IAA 接入（复活、槽位 +1、双倍金币）
- 埋点

**验收**：首关完成率 > 85%，人均广告 > 5 次。

### M4：上线准备

- 性能优化（低端机 30 帧）
- 合规检查
- 提审

---

## 7. IAA 接入

### 7.1 广告点位

| 点位 | 触发时机 | 奖励 | 频次限制 |
|---|---|---|---|
| 复活 | 血量归零 | 回 30% 血，保留场面 | 每局 1 次 |
| 槽位 +1 | 战斗开始前 | 本场手牌槽 +1 | 每局 2 次 |
| 双倍金币 | 战斗胜利后 | 本层金币 ×2 | 每层 1 次 |
| 免费刷新 | 商店 | 刷新不花钱 | 每局 2 次 |
| 每日卡牌 | 主界面 | 随机稀有卡 | 每日 1 次 |

### 7.2 代码示例

```typescript
class AdManager {
  private ad: WechatMinigame.RewardedVideoAd;

  init(adUnitId: string) {
    this.ad = wx.createRewardedVideoAd({ adUnitId });
    this.ad.onError((err) => console.error('[ad]', err));
  }

  show(): Promise<boolean> {
    return new Promise((resolve) => {
      this.ad.onClose((res) => resolve(res?.isEnded === true));
      this.ad.show().catch(() => this.ad.load().then(() => this.ad.show()));
    });
  }
}
```

### 7.3 频次控制

- 每局广告总次数上限 6 次
- 两次广告间隔 ≥ 60 秒
- 连续 3 次拒绝广告后，本局不再弹出

**广告必须由玩家主动点击，不做强制插屏。**

---

## 8. 埋点设计

### 8.1 关键事件

| 事件 | 参数 | 用途 |
|---|---|---|
| `run_start` | contract, bestLayer | 开局分布 |
| `layer_start` | layer, gold, hp, deckSize | 难度分析 |
| `layer_end` | layer, result, hpLoss, turns | 胜率曲线 |
| `card_pick` | cardId, layer, skipped | 卡牌强度 |
| `bomb` | handSize, slotCount | 爆牌频率 |
| `ad_show` | placement, layer | 广告效率 |
| `run_end` | layer, reason, duration | 流失分析 |

### 8.2 核心看板

1. **漏斗**：启动 → 首关 → 第 3 层 → 第 5 层 → 通关
2. **留存**：次日、3 日、7 日
3. **广告**：人均展示、点击率、eCPM
4. **平衡**：各层胜率、平均金币、爆牌次数分布

---

## 9. 合规清单

| 项 | 要求 |
|---|---|
| 版号 / 备案 | 小游戏需完成备案，内购需版号（本项目纯 IAA，仍需备案） |
| 实名认证 | 接入微信实名，未成年人限制游玩时长 |
| 防沉迷 | 未成年人 22:00–8:00 禁止游玩，法定节假日限时 |
| 广告合规 | 不得诱导分享，不得虚假宣传 |
| 隐私政策 | 首次启动展示，说明数据收集范围 |
| 抽奖概率 | 本项目无抽奖，若有需公示概率 |

**注意**：微信小游戏对"看广告复活"没有限制，但不得设计成"不看广告无法继续"。

---

## 10. 性能预算

| 项 | 目标 |
|---|---|
| 首屏加载 | < 3 秒（4G） |
| 战斗帧率 | 30 FPS（低端机） |
| 内存占用 | < 200 MB |
| 包体 | 主包 < 4 MB |

优化手段：
- 卡牌用图集，禁止散图
- 战斗动画用对象池
- 音效按需加载
- 关闭不必要的物理和 3D 模块

---

## 11. 风险清单

| 风险 | 影响 | 应对 |
|---|---|---|
| 槽位机制玩家不理解 | 首关流失 | 第 1 层用强制教学，演示一次爆牌 |
| 经济系统太复杂 | 劝退休闲用户 | 所有机会成本在 UI 上直接算好 |
| 卡牌数值失衡 | 某张卡必选 | 每版本看 `card_pick` 分布，超过 70% 必选则削弱 |
| 广告点位太硬 | 差评 | 全部改为主动点击，不做插屏 |
| 包体超标 | 无法上线 | M2 阶段就做包体监测 |
