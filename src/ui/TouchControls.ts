import { InputManager } from '../core/InputManager';

export class TouchControls {
  private root: HTMLElement;
  private isEnabled: boolean;
  private modeWalkGroup: HTMLElement | null = null;
  private modeDriveGroup: HTMLElement | null = null;

  constructor(root: HTMLElement, input: InputManager, isMobile: boolean) {
    this.root = root;
    this.isEnabled = isMobile || 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    if (!this.isEnabled) return;

    this.root.classList.add('active');
    this.root.innerHTML = `
      <div id="touch-joystick" class="touch-joystick">
        <div id="touch-knob" class="touch-knob"></div>
      </div>
      <div class="touch-buttons">
        <div id="touch-walk-btns" class="touch-row">
          <button id="tb-sprint" class="touch-btn" type="button">CORRER</button>
          <button id="tb-jump" class="touch-btn accent" type="button">PULAR</button>
        </div>
        <div id="touch-drive-btns" class="touch-row" style="display:none">
          <button id="tb-horn" class="touch-btn" type="button">BUZ</button>
          <button id="tb-brake" class="touch-btn" type="button">RÉ</button>
          <button id="tb-accel" class="touch-btn accent" type="button">ACEL</button>
        </div>
      </div>
    `;

    this.modeWalkGroup = this.root.querySelector('#touch-walk-btns');
    this.modeDriveGroup = this.root.querySelector('#touch-drive-btns');

    const stick = this.root.querySelector('#touch-joystick') as HTMLElement;
    const knob = this.root.querySelector('#touch-knob') as HTMLElement;
    const maxR = 36;
    let activeId: number | null = null;

    const updateStick = (clientX: number, clientY: number) => {
      const rect = stick.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      input.touchMoveX = dx / maxR;
      input.touchMoveY = -dy / maxR;
    };

    const resetStick = () => {
      activeId = null;
      knob.style.transform = 'translate(-50%, -50%)';
      input.touchMoveX = 0;
      input.touchMoveY = 0;
    };

    stick.addEventListener('pointerdown', (e) => {
      activeId = e.pointerId;
      stick.setPointerCapture(e.pointerId);
      updateStick(e.clientX, e.clientY);
    });
    stick.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activeId) return;
      updateStick(e.clientX, e.clientY);
    });
    stick.addEventListener('pointerup', (e) => {
      if (e.pointerId === activeId) resetStick();
    });
    stick.addEventListener('pointercancel', resetStick);

    const bindHold = (selector: string, setter: (v: boolean) => void) => {
      const btn = this.root.querySelector(selector) as HTMLElement;
      const on = (e: PointerEvent) => {
        e.preventDefault();
        btn.classList.add('pressed');
        setter(true);
      };
      const off = () => {
        btn.classList.remove('pressed');
        setter(false);
      };
      btn.addEventListener('pointerdown', on);
      btn.addEventListener('pointerup', off);
      btn.addEventListener('pointercancel', off);
      btn.addEventListener('pointerleave', off);
    };

    bindHold('#tb-sprint', (v) => (input.touchSprint = v));
    bindHold('#tb-jump', (v) => (input.touchJump = v));
    bindHold('#tb-accel', (v) => (input.touchAccel = v));
    bindHold('#tb-brake', (v) => (input.touchBrake = v));
    const hornBtn = this.root.querySelector('#tb-horn') as HTMLElement | null;
    if (hornBtn) {
      hornBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        hornBtn.classList.add('pressed');
        input.triggerHorn();
      });
      hornBtn.addEventListener('pointerup', () => hornBtn.classList.remove('pressed'));
      hornBtn.addEventListener('pointercancel', () => hornBtn.classList.remove('pressed'));
    }
  }

  public setDrivingMode(driving: boolean): void {
    if (!this.isEnabled || !this.modeWalkGroup || !this.modeDriveGroup) return;
    this.modeWalkGroup.style.display = driving ? 'none' : 'flex';
    this.modeDriveGroup.style.display = driving ? 'flex' : 'none';
  }
}
