# 贪吃蛇游戏 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 games 模块新增贪吃蛇游戏，Canvas 棋盘 + DOM 面板三栏布局，支持红色/金色食物、空格加速、撞墙撞身判定，接入现有排行榜系统。

**Architecture:** iframe 内纯 HTML/JS 实现。GameEngine（数据层）→ Renderer（Canvas 渲染）→ DOM UI 面板。通过 `window.parent.postMessage` 与 Vue 层 `GameDetailPage.vue` 通信。

**Tech Stack:** Vanilla JS + Canvas API + CSS（复用参考设计色板）

---

### Task 1: 创建目录结构和样式文件

**Files:**
- Create: `public/games/snake/src/.gitkeep`（保持 src 目录存在）
- Create: `public/games/snake/style.css`

- [ ] **Step 1: 创建目录**

Run: `mkdir -p public/games/snake/src`

- [ ] **Step 2: 写入 style.css**

```css
/* public/games/snake/style.css */

:root {
  --snake-bg: #FFF8F0;
  --snake-surface: #FFFFFF;
  --snake-primary: #E8973E;
  --snake-border: #E8DDD0;
  --snake-text: #3D2E1F;
  --snake-text-secondary: #7A6B5D;
  --snake-text-tertiary: #A89888;
  --snake-green-head: #4CAF50;
  --snake-green-body: #66BB6A;
  --snake-green-tail: #A5D6A7;
  --snake-green-grid: #E8F5E9;
  --snake-green-grid-line: #C8E6C9;
  --snake-red: #EF5350;
  --snake-gold: #FFD700;
  --snake-radius-sm: 4px;
  --snake-radius-md: 8px;
  --snake-radius-lg: 12px;
  --snake-radius-xl: 16px;
  --snake-shadow-sm: 0 1px 3px rgba(61, 46, 31, 0.04);
  --snake-shadow-md: 0 4px 12px rgba(61, 46, 31, 0.05);
  --snake-shadow-lg: 0 8px 24px rgba(61, 46, 31, 0.05);
  --snake-font: 'Inter', 'PingFang SC', 'Microsoft YaHei', sans-serif;
}

* { margin: 0; padding: 0; box-sizing: border-box; }

body {
  font-family: var(--snake-font);
  background: var(--snake-bg);
  color: var(--snake-text);
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

.page-wrapper {
  display: flex;
  gap: 20px;
  max-width: 900px;
  width: 100%;
  align-items: flex-start;
}

/* Left: Leaderboard */
.leaderboard {
  width: 200px;
  flex-shrink: 0;
  background: var(--snake-surface);
  border-radius: var(--snake-radius-lg);
  box-shadow: var(--snake-shadow-md);
  overflow: hidden;
}
.leaderboard-header {
  background: linear-gradient(135deg, #FFF3CD 0%, #D4EDDA 100%);
  padding: 14px 16px;
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  font-weight: 600;
}
.leaderboard-body {
  padding: 12px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.lb-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border-radius: var(--snake-radius-md);
}
.lb-row--gold { background: #FFF8E1; }
.lb-rank {
  font-size: 20px;
  line-height: 1;
  width: 28px;
  text-align: center;
}
.lb-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
  font-weight: 500;
  color: var(--snake-text);
}
.lb-score {
  font-size: 14px;
  font-weight: 600;
  color: var(--snake-primary);
}

/* Center: Game */
.game-center {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  min-width: 0;
}
.game-board-wrap {
  background: var(--snake-surface);
  border-radius: var(--snake-radius-xl);
  box-shadow: var(--snake-shadow-lg);
  padding: 16px;
  border: 2px solid var(--snake-green-grid-line);
  position: relative;
  overflow: hidden;
}
.game-board-wrap::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: var(--snake-radius-xl);
  box-shadow: inset 0 0 20px rgba(76, 175, 80, 0.08);
  pointer-events: none;
}
#game-canvas {
  display: block;
  border-radius: var(--snake-radius-md);
  background: var(--snake-green-grid);
}
.game-overlay {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.55);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border-radius: var(--snake-radius-xl);
  z-index: 10;
}
.game-overlay.hidden { display: none; }
.game-overlay__title {
  color: #fff;
  font-size: 28px;
  font-weight: 700;
  margin-bottom: 8px;
}
.game-overlay__score {
  color: rgba(255, 255, 255, 0.85);
  font-size: 18px;
  margin-bottom: 20px;
}

.grass-decor {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 6px;
  background: linear-gradient(to top, var(--snake-green-tail), transparent);
  border-radius: 0 0 var(--snake-radius-md) var(--snake-radius-md);
  opacity: 0.4;
  pointer-events: none;
}

.btn-row {
  display: flex;
  gap: 12px;
}
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 10px 28px;
  border-radius: var(--snake-radius-lg);
  font-family: var(--snake-font);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.15s ease;
  border: none;
}
.btn--outline {
  border: 2px solid var(--snake-primary);
  background: var(--snake-surface);
  color: var(--snake-primary);
}
.btn--outline:hover { background: #FFF8F0; }
.btn--primary {
  background: var(--snake-primary);
  color: #fff;
  box-shadow: var(--snake-shadow-sm);
}
.btn--primary:hover { background: #D4852E; }
.btn svg { flex-shrink: 0; }

/* Right: Stats */
.stats {
  width: 200px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.stat-card {
  background: var(--snake-surface);
  border-radius: var(--snake-radius-lg);
  box-shadow: var(--snake-shadow-md);
  padding: 14px 16px;
  transition: background 0.15s ease;
}
.stat-card:hover { background: #FFFDF9; }
.stat-card__header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.stat-card__label {
  font-size: 12px;
  font-weight: 500;
  color: var(--snake-text-tertiary);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}
.stat-card__value {
  font-size: 24px;
  font-weight: 700;
  line-height: 1.2;
}
.stat-card__value--accent { color: var(--snake-primary); }
.stat-card__unit {
  font-size: 14px;
  color: var(--snake-text-secondary);
  font-weight: 400;
}
.speed-bar-wrap {
  margin-top: 8px;
  height: 4px;
  background: #F5EFE6;
  border-radius: 9999px;
  overflow: hidden;
}
.speed-bar-fill {
  height: 100%;
  background: linear-gradient(90deg, var(--snake-green-head), var(--snake-green-body));
  border-radius: 9999px;
  transition: width 0.3s ease;
}

/* Responsive */
@media (max-width: 768px) {
  .page-wrapper { flex-direction: column; align-items: center; }
  .leaderboard, .stats { width: 100%; max-width: 400px; }
}
@media (max-width: 480px) {
  #game-canvas { width: 300px; height: 300px; }
}
```

- [ ] **Step 3: Commit**

```bash
git add public/games/snake/style.css
git commit -m "feat: 新增贪吃蛇游戏样式文件"
```

---

### Task 2: 创建 input.js（键盘输入处理）

**Files:**
- Create: `public/games/snake/src/input.js`

- [ ] **Step 1: 写入 input.js**

```js
/* public/games/snake/src/input.js */

/**
 * 键盘输入管理器
 * - 监听方向键上下左右
 * - 监听空格加速
 * - 提供方向队列（深度 2），由 Engine 逐帧消费
 */
class InputManager {
  constructor() {
    this._speedBoost = false;
    this._onDirection = null;
    this._onSpeedBoost = null;
    this._onPause = null;
    this._boundKeyDown = this._handleKeyDown.bind(this);
    this._boundKeyUp = this._handleKeyUp.bind(this);
  }

  /** 开始监听 */
  attach() {
    window.addEventListener('keydown', this._boundKeyDown);
    window.addEventListener('keyup', this._boundKeyUp);
  }

  /** 停止监听 */
  detach() {
    window.removeEventListener('keydown', this._boundKeyDown);
    window.removeEventListener('keyup', this._boundKeyUp);
  }

  /** 设置方向变更回调 dir: up|down|left|right */
  onDirection(cb) { this._onDirection = cb; }

  /** 设置加速状态变更回调 active: boolean */
  onSpeedBoost(cb) { this._onSpeedBoost = cb; }

  /** 设置暂停回调 */
  onPause(cb) { this._onPause = cb; }

  get speedBoost() { return this._speedBoost; }

  _handleKeyDown(e) {
    switch (e.key) {
      case 'ArrowUp':    e.preventDefault(); this._onDirection?.('up');    break;
      case 'ArrowDown':  e.preventDefault(); this._onDirection?.('down');  break;
      case 'ArrowLeft':  e.preventDefault(); this._onDirection?.('left');  break;
      case 'ArrowRight': e.preventDefault(); this._onDirection?.('right'); break;
      case ' ':
        e.preventDefault();
        if (!this._speedBoost) {
          this._speedBoost = true;
          this._onSpeedBoost?.(true);
        }
        break;
    }
  }

  _handleKeyUp(e) {
    if (e.key === ' ') {
      this._speedBoost = false;
      this._onSpeedBoost?.(false);
    }
  }
}

window.InputManager = InputManager;
```

- [ ] **Step 2: Commit**

```bash
git add public/games/snake/src/input.js
git commit -m "feat: 新增贪吃蛇键盘输入管理器"
```

---

### Task 3: 创建 engine.js（核心游戏引擎）

**Files:**
- Create: `public/games/snake/src/engine.js`

- [ ] **Step 1: 写入 engine.js**

```js
/* public/games/snake/src/engine.js */

const DIR_OPPOSITES = { up: 'down', down: 'up', left: 'right', right: 'left' };

class GameEngine {
  constructor(gridSize = 20) {
    this.gridSize = gridSize;
    this._stateChangeCb = null;
    this.reset();
  }

  /** 重置到初始状态 */
  reset() {
    this.body = [
      { x: 7, y: 10 },
      { x: 8, y: 10 },
      { x: 9, y: 10 },
    ];
    this.direction = 'right';
    this.directionQueue = [];
    this.redFood = null;
    this.goldenFood = null;
    this.score = 0;
    this.totalEaten = 0;
    this.isPaused = false;
    this.isGameOver = false;
    this.isSpeedBoost = false;
    this.lastTickTime = 0;
    this.tickAccumulator = 0;
    this._generateRedFood();
    this._emitState();
  }

  /** 状态快照（供 UI 面板读取） */
  get state() {
    return {
      score: this.score,
      length: this.body.length,
      speedLevel: this.speedLevel,
      direction: this.direction,
      isPaused: this.isPaused,
      isGameOver: this.isGameOver,
    };
  }

  /** 速度等级 1-10，每 5 个食物升一级 */
  get speedLevel() {
    if (this.totalEaten >= 40) return 10;
    if (this.totalEaten >= 35) return 9;
    if (this.totalEaten >= 30) return 8;
    if (this.totalEaten >= 25) return 7;
    if (this.totalEaten >= 20) return 6;
    if (this.totalEaten >= 15) return 5;
    if (this.totalEaten >= 10) return 4;
    if (this.totalEaten >= 5)  return 3;
    if (this.totalEaten >= 2)  return 2;
    return 1;
  }

  /** 当前等级的基础移动间隔（毫秒） */
  get baseInterval() {
    const map = { 1: 150, 2: 150, 3: 130, 4: 110, 5: 95, 6: 80, 7: 70, 8: 60, 9: 50, 10: 40 };
    return map[this.speedLevel] ?? 80;
  }

  /** 实际间隔（空格加速时减半） */
  get currentInterval() {
    return this.isSpeedBoost ? Math.floor(this.baseInterval / 2) : this.baseInterval;
  }

  get head() { return this.body[this.body.length - 1]; }

  /** 注册状态变化回调 */
  onStateChange(cb) { this._stateChangeCb = cb; }

  /* ---------- 输入接口 ---------- */

  /** 请求改变方向（由 InputManager 调用） */
  changeDirection(dir) {
    const currentDir = this.directionQueue.length > 0
      ? this.directionQueue[this.directionQueue.length - 1]
      : this.direction;
    if (dir === DIR_OPPOSITES[currentDir]) return;
    if (dir === currentDir) return;
    if (this.directionQueue.length >= 2) return;
    this.directionQueue.push(dir);
  }

  /** 设置空格加速状态 */
  setSpeedBoost(active) { this.isSpeedBoost = active; }

  /** 切换暂停 */
  togglePause() {
    this.isPaused = !this.isPaused;
    if (!this.isPaused) this.lastTickTime = performance.now();
    this._emitState();
  }

  /* ---------- 主循环 ---------- */

  /**
   * 由 Renderer 的 requestAnimationFrame 调用
   * @param {number} now - performance.now()
   */
  tick(now) {
    if (this.isPaused || this.isGameOver) return;
    if (this.lastTickTime === 0) this.lastTickTime = now;
    this.tickAccumulator += now - this.lastTickTime;
    this.lastTickTime = now;

    while (this.tickAccumulator >= this.currentInterval) {
      this.tickAccumulator -= this.currentInterval;
      this._step();
      if (this.isGameOver) {
        this._emitState();
        return;
      }
    }
  }

  /** 检测金色食物是否过期 */
  checkGoldenExpiry() {
    if (this.goldenFood && Date.now() >= this.goldenFood.expiresAt) {
      this.goldenFood = null;
    }
  }

  /* ---------- 内部逻辑 ---------- */

  _step() {
    // 消费方向队列
    if (this.directionQueue.length > 0) {
      this.direction = this.directionQueue.shift();
    }

    const h = this.head;
    const newHead = { x: h.x, y: h.y };
    switch (this.direction) {
      case 'up':    newHead.y--; break;
      case 'down':  newHead.y++; break;
      case 'left':  newHead.x--; break;
      case 'right': newHead.x++; break;
    }

    // 撞墙
    if (newHead.x < 0 || newHead.x >= this.gridSize ||
        newHead.y < 0 || newHead.y >= this.gridSize) {
      this.isGameOver = true;
      return;
    }

    // 先判断新蛇头是否吃到食物（决定后续是否移除尾段）
    const ateRed = this.redFood && newHead.x === this.redFood.x && newHead.y === this.redFood.y;
    const ateGolden = this.goldenFood && newHead.x === this.goldenFood.x && newHead.y === this.goldenFood.y;
    const willEat = ateRed || ateGolden;

    // 撞自身：如果吃食物则尾段不移除，需检查全部身体；否则排除尾段
    const checkEnd = willEat ? this.body.length : this.body.length - 1;
    for (let i = 0; i < checkEnd; i++) {
      if (this.body[i].x === newHead.x && this.body[i].y === newHead.y) {
        this.isGameOver = true;
        return;
      }
    }

    this.body.push(newHead);


    if (ateRed) {
      this.score += 10;
      this.totalEaten++;
      this._generateRedFood();
      // 20% 概率生成金色食物
      if (!this.goldenFood && Math.random() < 0.2) {
        this._generateGoldenFood();
      }
      // 吃了食物，不移除尾段（长度+1 已通过 push 完成）
    } else if (ateGolden) {
      this.score += 20;
      this.totalEaten++;
      this.goldenFood = null;
      // 不移除尾段
    } else {
      this.body.shift(); // 移除尾段
    }

    this._emitState();
  }

  _generateRedFood() {
    const pos = this._randomFreeCell();
    if (pos) this.redFood = pos;
  }

  _generateGoldenFood() {
    const pos = this._randomFreeCell();
    if (pos) {
      this.goldenFood = { ...pos, expiresAt: Date.now() + 8000 };
    }
  }

  /** 找一个未被蛇身和现有食物占据的随机格子 */
  _randomFreeCell() {
    const occupied = new Set(this.body.map(p => `${p.x},${p.y}`));
    if (this.redFood)  occupied.add(`${this.redFood.x},${this.redFood.y}`);
    if (this.goldenFood) occupied.add(`${this.goldenFood.x},${this.goldenFood.y}`);

    const free = [];
    for (let x = 0; x < this.gridSize; x++) {
      for (let y = 0; y < this.gridSize; y++) {
        if (!occupied.has(`${x},${y}`)) free.push({ x, y });
      }
    }
    return free.length > 0 ? free[Math.floor(Math.random() * free.length)] : null;
  }

  _emitState() {
    this._stateChangeCb?.(this.state);
  }
}

window.GameEngine = GameEngine;
```

- [ ] **Step 2: Commit**

```bash
git add public/games/snake/src/engine.js
git commit -m "feat: 新增贪吃蛇游戏引擎"
```

---

### Task 4: 创建 renderer.js（Canvas 渲染器）

**Files:**
- Create: `public/games/snake/src/renderer.js`

- [ ] **Step 1: 写入 renderer.js**

```js
/* public/games/snake/src/renderer.js */

const COLORS = {
  grid: '#E8F5E9',
  gridLine: 'rgba(200, 230, 201, 0.5)',
  border: '#C8E6C9',
  head: '#4CAF50',
  body: '#66BB6A',
  tail: '#A5D6A7',
  red: '#EF5350',
  redGlow: 'rgba(239, 83, 80, 0.5)',
  gold: '#FFD700',
  goldGlow: 'rgba(255, 215, 0, 0.4)',
  overlay: 'rgba(0, 0, 0, 0.55)',
};

class Renderer {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {GameEngine} engine
   */
  constructor(canvas, engine) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.engine = engine;
    this.cellSize = canvas.width / engine.gridSize; // 20
    this._animTime = 0;
    this._rafId = null;
    this._onGameOver = null; // 游戏结束回调
  }

  /** 设置游戏结束回调 */
  onGameOver(cb) { this._onGameOver = cb; }

  /** 启动渲染循环 */
  start() {
    this.engine.lastTickTime = performance.now();
    this._rafId = requestAnimationFrame((t) => this._loop(t));
  }

  /** 停止渲染循环 */
  stop() {
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  _loop(timestamp) {
    this._animTime = timestamp;
    if (!this.engine.isPaused && !this.engine.isGameOver) {
      this.engine.checkGoldenExpiry();
      this.engine.tick(timestamp);
    }
    this._draw();
    if (!this.engine.isGameOver) {
      this._rafId = requestAnimationFrame((t) => this._loop(t));
    } else {
      this._draw(); // 最后一帧画出游戏结束前的状态
      this._onGameOver?.();
    }
  }

  /* ========== 绘制 ========== */

  _draw() {
    const ctx = this.ctx;
    const size = this.canvas.width;

    // 背景
    ctx.fillStyle = COLORS.grid;
    ctx.fillRect(0, 0, size, size);

    // 网格线
    ctx.strokeStyle = COLORS.gridLine;
    ctx.lineWidth = 1;
    for (let i = 0; i <= this.engine.gridSize; i++) {
      const pos = i * this.cellSize;
      ctx.beginPath(); ctx.moveTo(pos, 0); ctx.lineTo(pos, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, pos); ctx.lineTo(size, pos); ctx.stroke();
    }

    // 金色食物（先画，在蛇下方）
    if (this.engine.goldenFood) this._drawGoldenFood();

    // 红色食物
    if (this.engine.redFood) this._drawRedFood();

    // 蛇身
    this._drawSnake();

    // 边框
    ctx.strokeStyle = COLORS.border;
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, size, size);
  }

  _drawSnake() {
    const ctx = this.ctx;
    const body = this.engine.body;
    const len = body.length;
    const cs = this.cellSize;
    const inset = 1; // 内缩，保持格子间距

    for (let i = 0; i < len; i++) {
      const seg = body[i];
      const isHead = (i === len - 1);

      // 颜色：头部 → 前 2/3 → 后 1/3 → 尾段
      if (isHead) {
        ctx.fillStyle = COLORS.head;
      } else if (i < 2) {
        ctx.fillStyle = COLORS.tail;
      } else {
        const ratio = (i - 2) / (len - 3); // 0..1 in body segment
        if (ratio < 0.33) {
          ctx.fillStyle = COLORS.tail;
        } else if (ratio < 0.66) {
          ctx.fillStyle = COLORS.body;
        } else {
          ctx.fillStyle = COLORS.head; // near head
        }
      }

      ctx.beginPath();
      ctx.roundRect(
        seg.x * cs + inset,
        seg.y * cs + inset,
        cs - inset * 2,
        cs - inset * 2,
        isHead ? 3 : 2
      );
      ctx.fill();

      // 蛇头眼睛
      if (isHead) {
        const cx = seg.x * cs + cs / 2;
        const cy = seg.y * cs + cs / 2;
        const dir = this.engine.direction;
        ctx.fillStyle = '#fff';
        if (dir === 'right') {
          this._drawEye(cx + 4, cy - 5);
          this._drawEye(cx + 4, cy + 5);
        } else if (dir === 'left') {
          this._drawEye(cx - 4, cy - 5);
          this._drawEye(cx - 4, cy + 5);
        } else if (dir === 'up') {
          this._drawEye(cx - 5, cy - 4);
          this._drawEye(cx + 5, cy - 4);
        } else {
          this._drawEye(cx - 5, cy + 4);
          this._drawEye(cx + 5, cy + 4);
        }
      }
    }
  }

  _drawEye(ex, ey) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.arc(ex, ey, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawRedFood() {
    const ctx = this.ctx;
    const f = this.engine.redFood;
    const cs = this.cellSize;
    const cx = f.x * cs + cs / 2;
    const cy = f.y * cs + cs / 2;

    // 脉冲动画：正弦波缩放 1.0 ~ 1.18
    const pulse = 1 + Math.sin(this._animTime / 200) * 0.09;
    const r = 8 * pulse;

    // 光晕
    ctx.fillStyle = COLORS.redGlow;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 2, 0, Math.PI * 2);
    ctx.fill();

    // 主体
    ctx.fillStyle = COLORS.red;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawGoldenFood() {
    const ctx = this.ctx;
    const f = this.engine.goldenFood;
    const cs = this.cellSize;
    const cx = f.x * cs + cs / 2;
    const cy = f.y * cs + cs / 2;

    // 剩余 2 秒闪烁
    const remaining = f.expiresAt - Date.now();
    if (remaining <= 2000 && Math.floor(this._animTime / 200) % 2 === 0) return;

    // 光晕
    ctx.fillStyle = COLORS.goldGlow;
    ctx.beginPath();
    ctx.arc(cx, cy, 12, 0, Math.PI * 2);
    ctx.fill();

    // 主体
    ctx.fillStyle = COLORS.gold;
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fill();

    // 八角旋转星形边框
    const rotation = this._animTime / 600;
    const spikes = 8;
    const outerR = 11;
    const innerR = 6;
    ctx.strokeStyle = 'rgba(255, 215, 0, 0.7)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const angle = (i * Math.PI) / spikes - Math.PI / 2 + rotation;
      const r = i % 2 === 0 ? outerR : innerR;
      const sx = cx + Math.cos(angle) * r;
      const sy = cy + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.stroke();
  }

  /** 绘制游戏结束蒙层（在 Canvas 上） */
  drawGameOverOverlay() {
    const ctx = this.ctx;
    const size = this.canvas.width;

    ctx.fillStyle = COLORS.overlay;
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = '#fff';
    ctx.font = 'bold 28px "Inter", "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('游戏结束', size / 2, size / 2 - 24);

    ctx.font = '18px "Inter", "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText(`得分: ${this.engine.score}`, size / 2, size / 2 + 16);
  }
}

window.Renderer = Renderer;
```

- [ ] **Step 2: Commit**

```bash
git add public/games/snake/src/renderer.js
git commit -m "feat: 新增贪吃蛇 Canvas 渲染器"
```

---

### Task 5: 创建 index.html（DOM 布局 + 串联 + postMessage）

**Files:**
- Create: `public/games/snake/index.html`

- [ ] **Step 1: 写入 index.html**

```html
<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>贪吃蛇</title>
  <link rel="stylesheet" href="./style.css" />
</head>
<body>

<div class="page-wrapper">
  <!-- 左栏：排行榜 -->
  <aside class="leaderboard">
    <div class="leaderboard-header">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#E8973E" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5C7 4 7 7 7 7"/>
        <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5C17 4 17 7 17 7"/>
        <path d="M4 22h16"/><path d="M10 22V12a5 5 0 0 1 10 0v10"/>
        <path d="M8 22V9a4 4 0 0 1 8 0v13"/>
        <line x1="12" y1="9" x2="12" y2="12"/>
      </svg>
      排行榜 Top 3
    </div>
    <div class="leaderboard-body">
      <div class="lb-row lb-row--gold"><span class="lb-rank">🥇</span><span class="lb-name">小天才</span><span class="lb-score">2,850</span></div>
      <div class="lb-row"><span class="lb-rank">🥈</span><span class="lb-name">贪吃达人</span><span class="lb-score">1,920</span></div>
      <div class="lb-row"><span class="lb-rank">🥉</span><span class="lb-name">蛇王小白</span><span class="lb-score">1,340</span></div>
    </div>
  </aside>

  <!-- 中栏：游戏棋盘 -->
  <section class="game-center">
    <div class="game-board-wrap">
      <canvas id="game-canvas" width="400" height="400"></canvas>
      <div id="game-over-overlay" class="game-overlay hidden">
        <div class="game-overlay__title">游戏结束</div>
        <div class="game-overlay__score" id="overlay-score">得分: 0</div>
        <button class="btn btn--primary" id="btn-restart-overlay">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
          </svg>
          重开
        </button>
      </div>
      <div class="grass-decor"></div>
    </div>
    <div class="btn-row">
      <button class="btn btn--outline" id="btn-pause">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="#E8973E"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
        <span id="btn-pause-label">暂停</span>
      </button>
      <button class="btn btn--primary" id="btn-restart">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
        </svg>
        重开
      </button>
    </div>
  </section>

  <!-- 右栏：状态面板 -->
  <aside class="stats">
    <div class="stat-card">
      <div class="stat-card__header">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#4CAF50" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>
        </svg>
        <span class="stat-card__label">方向</span>
      </div>
      <div class="stat-card__value" id="stat-direction" style="font-size:20px">右</div>
    </div>

    <div class="stat-card">
      <div class="stat-card__header">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="#E8973E"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
        <span class="stat-card__label">得分</span>
      </div>
      <div class="stat-card__value stat-card__value--accent" id="stat-score">0</div>
    </div>

    <div class="stat-card">
      <div class="stat-card__header">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#7A6B5D" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0z"/>
          <path d="m14.5 12.5 2-2"/><path d="m11.5 9.5 2-2"/><path d="m8.5 6.5 2-2"/><path d="m17.5 15.5 2-2"/>
        </svg>
        <span class="stat-card__label">长度</span>
      </div>
      <div class="stat-card__value" id="stat-length">3</div>
    </div>

    <div class="stat-card">
      <div class="stat-card__header">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#7A6B5D" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>
        </svg>
        <span class="stat-card__label">速度</span>
      </div>
      <div style="display:flex;align-items:baseline;gap:4px">
        <span class="stat-card__value" id="stat-speed">1</span>
        <span class="stat-card__unit">/ 10</span>
      </div>
      <div class="speed-bar-wrap">
        <div class="speed-bar-fill" id="speed-bar" style="width:10%"></div>
      </div>
    </div>
  </aside>
</div>

<script src="./src/input.js"></script>
<script src="./src/engine.js"></script>
<script src="./src/renderer.js"></script>
<script>
(function () {
  const canvas = document.getElementById('game-canvas');
  const overlay = document.getElementById('game-over-overlay');
  const overlayScore = document.getElementById('overlay-score');
  const btnPause = document.getElementById('btn-pause');
  const btnPauseLabel = document.getElementById('btn-pause-label');
  const btnRestart = document.getElementById('btn-restart');
  const btnRestartOverlay = document.getElementById('btn-restart-overlay');

  const DIR_LABELS = { up: '上', down: '下', left: '左', right: '右' };

  const engine = new GameEngine(20);
  const input = new InputManager();
  const renderer = new Renderer(canvas, engine);

  /* ---- 输入 -> 引擎 ---- */
  input.onDirection(function (dir) {
    if (!engine.isPaused && !engine.isGameOver) engine.changeDirection(dir);
  });
  input.onSpeedBoost(function (active) {
    if (!engine.isPaused && !engine.isGameOver) engine.setSpeedBoost(active);
  });
  input.attach();

  /* ---- 引擎状态 -> UI 面板 ---- */
  engine.onStateChange(function (st) {
    document.getElementById('stat-direction').textContent = DIR_LABELS[st.direction] || st.direction;
    document.getElementById('stat-score').textContent = st.score.toLocaleString();
    document.getElementById('stat-length').textContent = st.length;
    document.getElementById('stat-speed').textContent = st.speedLevel;
    document.getElementById('speed-bar').style.width = (st.speedLevel * 10) + '%';

    if (st.isPaused) {
      btnPauseLabel.textContent = '继续';
    } else {
      btnPauseLabel.textContent = '暂停';
    }
  });

  /* ---- 游戏结束 ---- */
  renderer.onGameOver(function () {
    renderer.drawGameOverOverlay();
    overlay.classList.remove('hidden');
    overlayScore.textContent = '得分: ' + engine.score.toLocaleString();
    input.detach();

    // postMessage 到父窗口
    window.parent.postMessage({
      type: 'game_over',
      score: engine.score,
      gameSlug: 'snake',
    }, '*');
  });

  /* ---- 按钮事件 ---- */
  function restart() {
    overlay.classList.add('hidden');
    renderer.stop();
    engine.reset();
    input.attach();
    renderer.start();
    btnPauseLabel.textContent = '暂停';
  }

  btnPause.addEventListener('click', function () {
    if (engine.isGameOver) return;
    engine.togglePause();
  });

  btnRestart.addEventListener('click', restart);
  btnRestartOverlay.addEventListener('click', restart);

  /* ---- 启动 ---- */
  renderer.start();
})();
</script>

</body>
</html>
```

- [ ] **Step 2: Commit**

```bash
git add public/games/snake/index.html
git commit -m "feat: 新增贪吃蛇游戏入口页面"
```

---

### Task 6: 注册游戏到 GamesPage

**Files:**
- Modify: `src/features/games/views/GamesPage.vue`

- [ ] **Step 1: 修改 GamesPage.vue — 新增 snake 条目**

在 `games` 数组末尾（`tetris` 条目之后）追加：

```ts
  {
    slug: "snake",
    title: "贪吃蛇",
    description: "经典贪吃蛇，吃红点长身体，金色加倍分，撞墙撞自己结束。",
    icon: markRaw(Snake),
  },
```

同时在 import 行添加 `Snake` 图标：

```ts
import { Grid2X2, Blocks, Snake } from "@lucide/vue"
```

完整修改如下：

```diff
 import { Grid2X2, Blocks } from "@lucide/vue"
```
改为：
```
 import { Grid2X2, Blocks, Snake } from "@lucide/vue"
```

在 `]` 闭合 `games` 数组前添加：
```
  {
    slug: "snake",
    title: "贪吃蛇",
    description: "经典贪吃蛇，吃红点长身体，金色加倍分，撞墙撞自己结束。",
    icon: markRaw(Snake),
  },
```

- [ ] **Step 2: Commit**

```bash
git add src/features/games/views/GamesPage.vue
git commit -m "feat: 游戏中心新增贪吃蛇入口"
```

---

### Task 7: 验证

**注意：** `roundRect()` 是较新的 Canvas API。如果目标环境不支持，需要在 renderer.js 首行添加 polyfill。

- [ ] **Step 1: 构建验证**

Run:
```bash
cd /Users/lychee/Workspace/new-blog && npm run build
```
Expected: build 成功，`dist/` 中包含 `games/snake/` 目录下的全部文件。

- [ ] **Step 2: 启动 dev server 并人工验证**

Run:
```bash
npm run dev
```

打开浏览器访问 `http://localhost:3001/games/snake`，验证：
1. 三栏布局正确显示（排行榜、棋盘、状态面板）
2. 方向键控制蛇移动
3. 红色食物可吃，得分 +10，长度 +1
4. 金色食物出现（吃完红色后有概率），得分 +20，长度 +1
5. 金色食物 8 秒后消失
6. 空格加速（蛇移动变快）
7. 撞墙/撞自己 → 游戏结束蒙层 + postMessage 发送
8. 暂停/重开按钮正常
9. 响应式布局（缩小浏览器窗口验证）

- [ ] **Step 3: Commit（如有修改）**

```bash
git add -A
git commit -m "fix: 贪吃蛇游戏问题修复"
```
