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
