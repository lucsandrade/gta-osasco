export class InputManager {
  private keys = new Set<string>();
  public moveX = 0; // -1 left, +1 right
  public moveY = 0; // +1 forward, -1 backward
  public sprint = false;
  public jump = false;
  public handbrake = false;

  // Touch inputs (combined with keyboard)
  public touchMoveX = 0;
  public touchMoveY = 0;
  public touchSprint = false;
  public touchJump = false;
  public touchAccel = false;
  public touchBrake = false;

  // One-shot action triggers
  private pendingInteract = false;
  private pendingToggleCam = false;
  private pendingCycleTime = false;
  private pendingToggleHelp = false;
  private pendingHorn = false;
  private pendingToggleMute = false;

  // Camera drag / wheel
  public orbitDeltaX = 0;
  public orbitDeltaY = 0;
  public wheelDelta = 0;
  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerUp: () => void;
  private boundWheel: (e: WheelEvent) => void;
  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;

    this.boundKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      if (!this.keys.has(code)) {
        if (code === 'KeyF' || code === 'KeyE') this.pendingInteract = true;
        if (code === 'KeyV') this.pendingToggleCam = true;
        if (code === 'KeyT') this.pendingCycleTime = true;
        if (code === 'KeyH') this.pendingToggleHelp = true;
        if (code === 'KeyB') this.pendingHorn = true;
        if (code === 'KeyN') this.pendingToggleMute = true;
      }
      this.keys.add(code);
    };

    this.boundKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };

    this.boundPointerDown = (e: PointerEvent) => {
      if (e.target !== canvas) return;
      this.isDragging = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    };

    this.boundPointerMove = (e: PointerEvent) => {
      if (!this.isDragging) return;
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.orbitDeltaX += dx;
      this.orbitDeltaY += dy;
    };

    this.boundPointerUp = () => {
      this.isDragging = false;
    };

    this.boundWheel = (e: WheelEvent) => {
      this.wheelDelta += Math.sign(e.deltaY);
    };

    window.addEventListener('keydown', this.boundKeyDown, { passive: false });
    window.addEventListener('keyup', this.boundKeyUp);
    canvas.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('pointermove', this.boundPointerMove);
    window.addEventListener('pointerup', this.boundPointerUp);
    window.addEventListener('pointercancel', this.boundPointerUp);
    canvas.addEventListener('wheel', this.boundWheel, { passive: true });
  }

  public update(): void {
    let kx = 0;
    let ky = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky -= 1;

    if (this.touchAccel) ky = Math.max(ky, 1);
    if (this.touchBrake) ky = Math.min(ky, -1);

    this.moveX = Math.max(-1, Math.min(1, kx + this.touchMoveX));
    this.moveY = Math.max(-1, Math.min(1, ky + this.touchMoveY));

    this.sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchSprint;
    this.jump = this.keys.has('Space') || this.touchJump;
    this.handbrake = this.keys.has('Space');
  }

  public triggerInteract(): void {
    this.pendingInteract = true;
  }

  public triggerToggleCamera(): void {
    this.pendingToggleCam = true;
  }

  public triggerCycleTime(): void {
    this.pendingCycleTime = true;
  }

  public triggerToggleHelp(): void {
    this.pendingToggleHelp = true;
  }

  public triggerHorn(): void {
    this.pendingHorn = true;
  }

  public triggerToggleMute(): void {
    this.pendingToggleMute = true;
  }

  public consumeInteract(): boolean {
    const v = this.pendingInteract;
    this.pendingInteract = false;
    return v;
  }

  public consumeToggleCamera(): boolean {
    const v = this.pendingToggleCam;
    this.pendingToggleCam = false;
    return v;
  }

  public consumeCycleTime(): boolean {
    const v = this.pendingCycleTime;
    this.pendingCycleTime = false;
    return v;
  }

  public consumeToggleHelp(): boolean {
    const v = this.pendingToggleHelp;
    this.pendingToggleHelp = false;
    return v;
  }

  public consumeHorn(): boolean {
    const v = this.pendingHorn;
    this.pendingHorn = false;
    return v;
  }

  public consumeToggleMute(): boolean {
    const v = this.pendingToggleMute;
    this.pendingToggleMute = false;
    return v;
  }

  public consumeOrbit(): { dx: number; dy: number; wheel: number } {
    const out = { dx: this.orbitDeltaX, dy: this.orbitDeltaY, wheel: this.wheelDelta };
    this.orbitDeltaX = 0;
    this.orbitDeltaY = 0;
    this.wheelDelta = 0;
    return out;
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    this.canvas.removeEventListener('pointerdown', this.boundPointerDown);
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerup', this.boundPointerUp);
    window.removeEventListener('pointercancel', this.boundPointerUp);
    this.canvas.removeEventListener('wheel', this.boundWheel);
  }
}
