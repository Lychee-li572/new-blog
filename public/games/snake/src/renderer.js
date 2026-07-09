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
    this._onGameOver = null;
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
    const inset = 1;

    for (let i = 0; i < len; i++) {
      const seg = body[i];
      const isHead = (i === len - 1);

      // 颜色：尾段最淡 → 前 1/3 尾色 → 中 1/3 体色 → 近头部色 → 蛇头最深
      if (isHead) {
        ctx.fillStyle = COLORS.head;
      } else if (i < 2) {
        ctx.fillStyle = COLORS.tail;
      } else {
        const ratio = (i - 2) / (len - 3);
        if (ratio < 0.33) {
          ctx.fillStyle = COLORS.tail;
        } else if (ratio < 0.66) {
          ctx.fillStyle = COLORS.body;
        } else {
          ctx.fillStyle = COLORS.head;
        }
      }

      const rx = seg.x * cs + inset;
      const ry = seg.y * cs + inset;
      const rs = cs - inset * 2;
      const rr = isHead ? 3 : 2;

      ctx.beginPath();
      ctx.moveTo(rx + rr, ry);
      ctx.lineTo(rx + rs - rr, ry);
      ctx.arcTo(rx + rs, ry, rx + rs, ry + rr, rr);
      ctx.lineTo(rx + rs, ry + rs - rr);
      ctx.arcTo(rx + rs, ry + rs, rx + rs - rr, ry + rs, rr);
      ctx.lineTo(rx + rr, ry + rs);
      ctx.arcTo(rx, ry + rs, rx, ry + rs - rr, rr);
      ctx.lineTo(rx, ry + rr);
      ctx.arcTo(rx, ry, rx + rr, ry, rr);
      ctx.closePath();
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

  /** 绘制游戏结束蒙层 */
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
    ctx.fillText('得分: ' + this.engine.score, size / 2, size / 2 + 16);
  }
}

window.Renderer = Renderer;
