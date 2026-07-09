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

  /** 速度等级 1-10，初始 1-2 级每 2 个食物升一级，之后每 5 个升一级 */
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
    const map = { 1: 250, 2: 250, 3: 220, 4: 185, 5: 160, 6: 135, 7: 115, 8: 100, 9: 85, 10: 70 };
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

    // 撞自身：吃食物则尾段不移除需检查全部，否则排除尾段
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
    } else if (ateGolden) {
      this.score += 20;
      this.totalEaten++;
      this.goldenFood = null;
    } else {
      this.body.shift();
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
