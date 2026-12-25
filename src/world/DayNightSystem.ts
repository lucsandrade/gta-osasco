import * as THREE from 'three';

const TIME_PRESETS = [9.5, 13.0, 17.0, 18.18, 21.0]; // hours

export class DayNightSystem {
  public timeHours = 10.5; // Starts at crisp sunny 10:30 AM
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly skyMesh: THREE.Mesh;
  public isNightFactor = 0; // 0 = day, 1 = night

  private skyUniforms: {
    uTopColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uTime: { value: number };
    uCloudOpacity: { value: number };
  };
  private scene: THREE.Scene;
  private windowMaterials: THREE.MeshStandardMaterial[] = [];
  private nearLampLights: [THREE.PointLight, THREE.PointLight];
  private lampPositions: Array<{ x: number; z: number }> = [];
  private elapsed = 0;
  private presetIdx = 0;
  private targetTime: number | null = null;
  private shadowTexelSize = 180 / 2048;

  constructor(scene: THREE.Scene, isMobile: boolean) {
    this.scene = scene;

    this.hemiLight = new THREE.HemisphereLight('#d9ecff', '#a89f8d', 1.15);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff5e0', 2.25);
    this.sunLight.castShadow = true;
    const mapSize = isMobile ? 1024 : 2048;
    this.shadowTexelSize = 180 / mapSize;
    this.sunLight.shadow.mapSize.set(mapSize, mapSize);
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 360;
    this.sunLight.shadow.camera.left = -90;
    this.sunLight.shadow.camera.right = 90;
    this.sunLight.shadow.camera.top = 90;
    this.sunLight.shadow.camera.bottom = -90;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.04;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.skyUniforms = {
      uTopColor: { value: new THREE.Color('#4a8cd4') },
      uHorizonColor: { value: new THREE.Color('#cde2f5') },
      uSunColor: { value: new THREE.Color('#fff7df') },
      uSunDir: { value: new THREE.Vector3(0.4, 0.7, -0.5).normalize() },
      uTime: { value: 0 },
      uCloudOpacity: { value: 0.42 },
    };

    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this.skyUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform float uTime;
        uniform float uCloudOpacity;
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(234.34, 435.345));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }

        float noise2(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y * 0.92 + 0.08, 0.0, 1.0);
          vec3 sky = mix(uHorizonColor, uTopColor, pow(h, 0.58));
          float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
          sky += uSunColor * pow(sunAmt, 10.0) * 0.28;
          sky += uSunColor * smoothstep(0.9965, 0.9992, sunAmt) * 1.4;

          // Soft drifting cumulus clouds
          if (dir.y > 0.04 && uCloudOpacity > 0.01) {
            vec2 uv = dir.xz / (dir.y + 0.24) * 1.15 + vec2(uTime * 0.012, uTime * 0.005);
            float n = noise2(uv) * 0.6 + noise2(uv * 2.15 + 4.3) * 0.28 + noise2(uv * 4.4) * 0.12;
            float cloud = smoothstep(0.56, 0.78, n) * smoothstep(0.04, 0.26, dir.y);
            vec3 cloudCol = mix(uHorizonColor, vec3(1.0, 0.985, 0.96), 0.72);
            sky = mix(sky, cloudCol, cloud * uCloudOpacity);
          }

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });

    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(920, 28, 18), skyMat);
    this.skyMesh.frustumCulled = false;
    this.scene.add(this.skyMesh);

    // 2 lightweight warm golden point lights that snap to the nearest streetlamps at dusk/night
    const lp1 = new THREE.PointLight('#ffc878', 0, 28, 1.7);
    const lp2 = new THREE.PointLight('#ffc878', 0, 28, 1.7);
    this.nearLampLights = [lp1, lp2];
    this.scene.add(lp1, lp2);

    this.applyAtmosphere();
  }

  public registerWindowMaterial(mat: THREE.MeshStandardMaterial): void {
    this.windowMaterials.push(mat);
  }

  public setLampPositions(positions: Array<{ x: number; z: number }>): void {
    this.lampPositions = positions;
  }

  public cycleTimeOfDay(): void {
    this.presetIdx = (this.presetIdx + 1) % TIME_PRESETS.length;
    this.targetTime = TIME_PRESETS[this.presetIdx];
  }

  public getClockString(): string {
    const h = Math.floor(((this.timeHours % 24) + 24) % 24);
    const m = Math.floor((((this.timeHours % 1) + 1) % 1) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  public update(dt: number, focusPos: THREE.Vector3): void {
    this.elapsed += dt;
    this.skyUniforms.uTime.value = this.elapsed;

    if (this.targetTime !== null) {
      let diff = this.targetTime - this.timeHours;
      if (diff < -12) diff += 24;
      if (diff > 12) diff -= 24;
      if (Math.abs(diff) < 0.04) {
        this.timeHours = this.targetTime;
        this.targetTime = null;
      } else {
        this.timeHours = (this.timeHours + diff * Math.min(1, dt * 4.5) + 24) % 24;
      }
    } else {
      // Gentle natural progression (~1 game minute per real second * 0.12 = calm sky drift)
      this.timeHours = (this.timeHours + dt * 0.008) % 24;
    }

    this.applyAtmosphere();
    this.skyUniforms.uCloudOpacity.value = THREE.MathUtils.lerp(0.46, 0.08, this.isNightFactor);

    // Snap the 2 warm evening PointLights to the nearest streetlamps around player
    const lampIntensity = this.isNightFactor > 0.08 ? this.isNightFactor * 36 : 0;
    if (lampIntensity > 0 && this.lampPositions.length > 0) {
      let b1 = -1, d1 = Infinity;
      let b2 = -1, d2 = Infinity;
      for (let i = 0; i < this.lampPositions.length; i++) {
        const lp = this.lampPositions[i];
        const dx = lp.x - focusPos.x;
        const dz = lp.z - focusPos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < d1) {
          d2 = d1; b2 = b1;
          d1 = dSq; b1 = i;
        } else if (dSq < d2) {
          d2 = dSq; b2 = i;
        }
      }
      if (b1 >= 0) {
        const p = this.lampPositions[b1];
        this.nearLampLights[0].position.set(p.x, 5.8, p.z);
        this.nearLampLights[0].intensity = lampIntensity;
      }
      if (b2 >= 0) {
        const p = this.lampPositions[b2];
        this.nearLampLights[1].position.set(p.x, 5.8, p.z);
        this.nearLampLights[1].intensity = lampIntensity * 0.85;
      }
    } else {
      this.nearLampLights[0].intensity = 0;
      this.nearLampLights[1].intensity = 0;
    }

    // Keep sky dome centered around player
    this.skyMesh.position.set(focusPos.x, 0, focusPos.z);

    // Snap directional shadow camera target to texel grid to prevent shimmering
    const snapX = Math.round(focusPos.x / this.shadowTexelSize) * this.shadowTexelSize;
    const snapZ = Math.round(focusPos.z / this.shadowTexelSize) * this.shadowTexelSize;
    const sunDir = this.skyUniforms.uSunDir.value;
    const dist = 165;
    this.sunLight.target.position.set(snapX, 0, snapZ);
    this.sunLight.position.set(
      snapX + sunDir.x * dist,
      Math.max(35, sunDir.y * dist),
      snapZ + sunDir.z * dist
    );
    this.sunLight.target.updateMatrixWorld();
  }

  private applyAtmosphere(): void {
    const t = this.timeHours;
    // Solar elevation angle (-1 midnight to +1 noon)
    const phase = ((t - 6) / 12) * Math.PI;
    const elev = Math.sin(phase);
    const azim = Math.cos(phase);

    const sunDir = new THREE.Vector3(azim * 0.85, Math.max(0.18, elev), -0.46).normalize();
    this.skyUniforms.uSunDir.value.copy(sunDir);

    const dayColor = {
      top: new THREE.Color('#4789d4'),
      horizon: new THREE.Color('#cfe3f5'),
      sun: new THREE.Color('#fff5dc'),
      fog: new THREE.Color('#d2e4f2'),
      hemiSky: new THREE.Color('#d8ecff'),
      hemiGround: new THREE.Color('#a89d8b'),
    };
    const sunsetColor = {
      top: new THREE.Color('#4b5d94'),
      horizon: new THREE.Color('#f4a678'),
      sun: new THREE.Color('#ffbe78'),
      fog: new THREE.Color('#e8b89d'),
      hemiSky: new THREE.Color('#ffd3a8'),
      hemiGround: new THREE.Color('#7a6558'),
    };
    const nightColor = {
      top: new THREE.Color('#0f1b33'),
      horizon: new THREE.Color('#25385c'),
      sun: new THREE.Color('#a8c4ff'),
      fog: new THREE.Color('#1f2f4d'),
      hemiSky: new THREE.Color('#5a79a8'),
      hemiGround: new THREE.Color('#2a2d36'),
    };

    const top = new THREE.Color();
    const horizon = new THREE.Color();
    const sun = new THREE.Color();
    const fog = new THREE.Color();
    const hemiSky = new THREE.Color();
    const hemiGround = new THREE.Color();

    if (elev >= 0.28) {
      top.copy(dayColor.top);
      horizon.copy(dayColor.horizon);
      sun.copy(dayColor.sun);
      fog.copy(dayColor.fog);
      hemiSky.copy(dayColor.hemiSky);
      hemiGround.copy(dayColor.hemiGround);
      this.sunLight.intensity = 2.15 + Math.min(0.25, (elev - 0.28) * 0.35);
      this.hemiLight.intensity = 1.12;
      this.isNightFactor = 0;
    } else if (elev >= -0.02) {
      const k = THREE.MathUtils.clamp((0.28 - elev) / 0.3, 0, 1);
      top.lerpColors(dayColor.top, sunsetColor.top, k);
      horizon.lerpColors(dayColor.horizon, sunsetColor.horizon, k);
      sun.lerpColors(dayColor.sun, sunsetColor.sun, k);
      fog.lerpColors(dayColor.fog, sunsetColor.fog, k);
      hemiSky.lerpColors(dayColor.hemiSky, sunsetColor.hemiSky, k);
      hemiGround.lerpColors(dayColor.hemiGround, sunsetColor.hemiGround, k);
      this.sunLight.intensity = THREE.MathUtils.lerp(2.15, 1.35, k);
      this.hemiLight.intensity = THREE.MathUtils.lerp(1.12, 0.82, k);
      this.isNightFactor = k * 0.45;
    } else {
      const k = THREE.MathUtils.clamp((-0.02 - elev) / 0.28, 0, 1);
      top.lerpColors(sunsetColor.top, nightColor.top, k);
      horizon.lerpColors(sunsetColor.horizon, nightColor.horizon, k);
      sun.lerpColors(sunsetColor.sun, nightColor.sun, k);
      fog.lerpColors(sunsetColor.fog, nightColor.fog, k);
      hemiSky.lerpColors(sunsetColor.hemiSky, nightColor.hemiSky, k);
      hemiGround.lerpColors(sunsetColor.hemiGround, nightColor.hemiGround, k);
      this.sunLight.intensity = THREE.MathUtils.lerp(1.35, 0.65, k);
      this.hemiLight.intensity = THREE.MathUtils.lerp(0.82, 0.52, k);
      this.isNightFactor = THREE.MathUtils.lerp(0.45, 1, k);
    }

    this.skyUniforms.uTopColor.value.copy(top);
    this.skyUniforms.uHorizonColor.value.copy(horizon);
    this.skyUniforms.uSunColor.value.copy(sun);
    this.sunLight.color.copy(sun);
    this.hemiLight.color.copy(hemiSky);
    this.hemiLight.groundColor.copy(hemiGround);

    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.copy(fog);
    }
    this.scene.background = fog;

    for (const wm of this.windowMaterials) {
      wm.emissiveIntensity = this.isNightFactor * 0.9;
    }
  }
}
