import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export type QualityPreset = 'low' | 'medium' | 'high';

export class Engine {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly isMobile: boolean;
  public quality: QualityPreset;
  private rafId: number | null = null;
  private lastTime = 0;
  private updateFn: ((dt: number) => void) | null = null;
  private resizeListener: () => void;

  constructor(canvas: HTMLCanvasElement) {
    this.isMobile =
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
      window.matchMedia('(pointer: coarse)').matches;

    let saved: QualityPreset | null = null;
    try {
      const raw = localStorage.getItem('gta-osasco-quality');
      if (raw === 'low' || raw === 'medium' || raw === 'high') saved = raw;
    } catch {
      saved = null;
    }
    this.quality = saved ?? (this.isMobile ? 'medium' : 'high');

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#c8dff2');
    this.scene.fog = new THREE.Fog('#cfe1f0', 210, 780);

    // Procedural PMREM environment reflections for glossy cars, windows, and alloy rims
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = envTex;
    this.scene.environmentIntensity = 0.55;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(
      60,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.25,
      1100
    );

    this.setQuality(this.quality);

    this.resizeListener = () => {
      const w = window.innerWidth;
      const h = Math.max(1, window.innerHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(this.getPixelRatioForQuality(this.quality));
      this.renderer.setSize(w, h, false);
    };
    window.addEventListener('resize', this.resizeListener);
  }

  private getPixelRatioForQuality(q: QualityPreset): number {
    const dpr = window.devicePixelRatio || 1;
    if (q === 'low') return 1;
    if (q === 'medium') return Math.min(dpr, 1.35);
    return Math.min(dpr, 2);
  }

  public setQuality(preset: QualityPreset): void {
    this.quality = preset;
    try {
      localStorage.setItem('gta-osasco-quality', preset);
    } catch {
      // ignore storage errors
    }
    this.renderer.setPixelRatio(this.getPixelRatioForQuality(preset));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.shadowMap.enabled = preset !== 'low';
    this.renderer.shadowMap.needsUpdate = true;

    if (this.scene.fog instanceof THREE.Fog) {
      if (preset === 'low') {
        this.scene.fog.near = 130;
        this.scene.fog.far = 420;
        this.scene.environmentIntensity = 0.25;
      } else if (preset === 'medium') {
        this.scene.fog.near = 175;
        this.scene.fog.far = 620;
        this.scene.environmentIntensity = 0.48;
      } else {
        this.scene.fog.near = 210;
        this.scene.fog.far = 780;
        this.scene.environmentIntensity = 0.58;
      }
    }
  }

  public cycleQuality(): QualityPreset {
    const order: QualityPreset[] = ['low', 'medium', 'high'];
    const next = order[(order.indexOf(this.quality) + 1) % order.length];
    this.setQuality(next);
    return next;
  }

  public start(onUpdate: (dt: number) => void): void {
    this.updateFn = onUpdate;
    this.lastTime = performance.now();
    const tick = (now: number) => {
      this.rafId = requestAnimationFrame(tick);
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
      if (this.updateFn) {
        this.updateFn(dt);
      }
      this.renderer.render(this.scene, this.camera);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public dispose(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.resizeListener);
    this.renderer.dispose();
  }
}
