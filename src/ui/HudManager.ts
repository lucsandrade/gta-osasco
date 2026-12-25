import { LandmarkData, OsascoMapData } from '../types/map';
import { CameraMode } from '../core/CameraController';
import { QualityPreset } from '../core/Engine';
import { MinimapRenderer } from './MinimapRenderer';
import { VehicleEntity } from '../entities/VehicleManager';
import { LocationInfo } from '../world/WorldIndex';
import { MinimapTrafficDot } from '../entities/TrafficSystem';
import { ActiveCheckpoint, MissionDef } from '../gameplay/MissionSystem';

const QUALITY_LABELS: Record<QualityPreset, string> = {
  low: 'Baixa',
  medium: 'Média',
  high: 'Alta',
};

export interface MarkerProjection {
  visible: boolean;
  x: number;
  y: number;
  offscreen: boolean;
  label: string;
  distMeters: number;
  color: string;
}

export class HudManager {
  public readonly minimap: MinimapRenderer;
  public readonly discovered = new Set<string>();
  public activeLandmarkId: string | null = 'calcadao';
  public money = 250;

  private mapData: OsascoMapData;
  private missions: MissionDef[];
  private completedMissionIds: Set<string>;
  private activeTab: 'missions' | 'landmarks' = 'missions';
  private drawerOpen = false;
  private lastMissionKey = '';

  private tagEl: HTMLElement;
  private progressEl: HTMLElement;
  private titleEl: HTMLElement;
  private storyEl: HTMLElement;
  private metaRowEl: HTMLElement;
  private rewardEl: HTMLElement;
  private timerEl: HTMLElement;
  private targetNameEl: HTMLElement;
  private targetDistEl: HTMLElement;
  private toggleBtnEl: HTMLElement;
  private drawerEl: HTMLElement;
  private tabsEl: HTMLElement;
  private listEl: HTMLElement;
  private clockEl: HTMLElement;
  private moneyEl: HTMLElement;
  private speedPillEl: HTMLElement;
  private speedNumEl: HTMLElement;
  private streetNameEl: HTMLElement;
  private streetNbEl: HTMLElement;
  private promptPillEl: HTMLElement;
  private promptTextEl: HTMLElement;
  private camLabelEl: HTMLElement;
  private muteBtnEl: HTMLElement;
  private qualityLabelEl: HTMLElement;
  private markerEl: HTMLElement;
  private markerDotEl: HTMLElement;
  private markerLabelEl: HTMLElement;
  private markerDistEl: HTMLElement;
  private toastEl: HTMLElement;
  private helpEl: HTMLElement;
  private toastTimer: number | null = null;
  private onStartMission: (id: string) => void;
  private onStopMission: () => void;

  constructor(
    root: HTMLElement,
    mapData: OsascoMapData,
    missions: MissionDef[],
    completedMissionIds: Set<string>,
    initialQuality: QualityPreset,
    initialMuted: boolean,
    callbacks: {
      onToggleCamera: () => void;
      onCycleTime: () => void;
      onInteract: () => void;
      onToggleMute: () => void;
      onCycleQuality: () => void;
      onStartMission: (id: string) => void;
      onStopMission: () => void;
    }
  ) {
    this.mapData = mapData;
    this.missions = missions;
    this.completedMissionIds = completedMissionIds;
    this.onStartMission = callbacks.onStartMission;
    this.onStopMission = callbacks.onStopMission;

    root.innerHTML = `
      <div id="mission-3d-marker" class="mission-3d-marker">
        <span id="marker-dot" class="marker-dot"></span>
        <span id="marker-label">Objetivo</span>
        <span id="marker-dist" class="marker-dist">0 m</span>
      </div>

      <div class="hud-panel hud-mission">
        <div class="mission-header">
          <span id="hud-mission-tag" class="mission-tag">FASE 3 • MISSÕES</span>
          <span id="hud-progress" class="mission-progress">0/4</span>
        </div>
        <div id="hud-mission-title" class="mission-title">Dogão da Estação</div>
        <div id="hud-mission-story" class="mission-story"></div>
        <div id="hud-mission-meta" class="mission-meta-row">
          <span id="hud-mission-reward" class="mission-reward">R$ 180,00</span>
          <span id="hud-mission-timer" class="mission-timer" style="display:none">02:00</span>
        </div>
        <div class="mission-target">
          <strong id="hud-target-name">Dogão</strong>
          <span id="hud-target-dist" class="mission-dist">-- m</span>
        </div>
        <button id="landmark-toggle" class="landmark-toggle-btn" type="button">
          Missões &amp; Locais ▾
        </button>
        <div id="hud-drawer" style="display:none">
          <div id="drawer-tabs" class="drawer-tabs">
            <button id="tab-missions" class="drawer-tab active" type="button">Missões</button>
            <button id="tab-landmarks" class="drawer-tab" type="button">Locais</button>
          </div>
          <div id="landmark-list" class="landmark-list open"></div>
        </div>
      </div>

      <div class="hud-status">
        <div class="hud-panel status-pill">
          <button id="hud-clock-btn" class="clock-btn" type="button" title="Avançar horário (T)">
            <span id="hud-clock">10:30</span>
            <span class="clock-hint">T</span>
          </button>
          <div class="status-sep"></div>
          <div id="hud-money" class="money-val">R$ 250,00</div>
        </div>
        <div id="hud-speed-pill" class="hud-panel speed-pill">
          <span id="hud-speed-num" class="speed-num">0</span>
          <span class="speed-unit">km/h</span>
        </div>
      </div>

      <div class="hud-minimap-wrap">
        <div class="minimap-frame">
          <canvas id="minimap-canvas"></canvas>
        </div>
        <div class="hud-panel street-pill">
          <div id="hud-street-name" class="street-name">Largo de Osasco</div>
          <div id="hud-street-nb" class="street-nb">Centro • Osasco</div>
        </div>
      </div>

      <div class="hud-actions">
        <button id="hud-prompt-pill" class="hud-panel prompt-pill" type="button">
          <span class="keycap">F</span>
          <span id="hud-prompt-text">Entrar no carro</span>
        </button>
        <div class="cam-row">
          <button id="hud-cam-btn" class="hud-panel cam-btn" type="button">
            <span class="keycap">V</span>
            <span id="hud-cam-label">3ª Pessoa</span>
          </button>
          <button id="hud-quality-btn" class="hud-panel cam-btn cam-btn-compact" type="button" title="Qualidade gráfica">
            <span>⚙</span>
            <span id="hud-quality-label">${QUALITY_LABELS[initialQuality]}</span>
          </button>
          <button id="hud-mute-btn" class="hud-panel cam-btn cam-btn-compact" type="button" title="Ligar/Mutar som (N)">
            ${initialMuted ? '🔇' : '🔊'}
          </button>
          <button id="hud-help-btn" class="hud-panel cam-btn cam-btn-compact" type="button" title="Controles (H)">
            <span class="keycap">H</span>
          </button>
        </div>
      </div>

      <div id="hud-toast" class="hud-panel hud-toast"></div>

      <div id="hud-help" class="hud-panel hud-help">
        <h3>
          <span>Controles — GTA Osasco</span>
          <button id="help-close-btn" class="help-close" type="button">×</button>
        </h3>
        <div class="help-grid">
          <span class="keycap">WASD</span><span>Andar / Dirigir</span>
          <span class="keycap">Shift</span><span>Correr (a pé)</span>
          <span class="keycap">Espaço</span><span>Pular / Freio de mão</span>
          <span class="keycap">F / E</span><span>Entrar / Sair do carro</span>
          <span class="keycap">B</span><span>Buzinar (no carro)</span>
          <span class="keycap">V</span><span>Alternar 3ª / 1ª pessoa</span>
          <span class="keycap">N</span><span>Ligar / Mutar som</span>
          <span class="keycap">T</span><span>Mudar horário do dia</span>
          <span class="keycap">Mouse</span><span>Arraste para girar câmera</span>
        </div>
      </div>
    `;

    this.tagEl = root.querySelector('#hud-mission-tag')!;
    this.progressEl = root.querySelector('#hud-progress')!;
    this.titleEl = root.querySelector('#hud-mission-title')!;
    this.storyEl = root.querySelector('#hud-mission-story')!;
    this.metaRowEl = root.querySelector('#hud-mission-meta')!;
    this.rewardEl = root.querySelector('#hud-mission-reward')!;
    this.timerEl = root.querySelector('#hud-mission-timer')!;
    this.targetNameEl = root.querySelector('#hud-target-name')!;
    this.targetDistEl = root.querySelector('#hud-target-dist')!;
    this.toggleBtnEl = root.querySelector('#landmark-toggle')!;
    this.drawerEl = root.querySelector('#hud-drawer')!;
    this.tabsEl = root.querySelector('#drawer-tabs')!;
    this.listEl = root.querySelector('#landmark-list')!;
    this.clockEl = root.querySelector('#hud-clock')!;
    this.moneyEl = root.querySelector('#hud-money')!;
    this.speedPillEl = root.querySelector('#hud-speed-pill')!;
    this.speedNumEl = root.querySelector('#hud-speed-num')!;
    this.streetNameEl = root.querySelector('#hud-street-name')!;
    this.streetNbEl = root.querySelector('#hud-street-nb')!;
    this.promptPillEl = root.querySelector('#hud-prompt-pill')!;
    this.promptTextEl = root.querySelector('#hud-prompt-text')!;
    this.camLabelEl = root.querySelector('#hud-cam-label')!;
    this.muteBtnEl = root.querySelector('#hud-mute-btn')!;
    this.qualityLabelEl = root.querySelector('#hud-quality-label')!;
    this.markerEl = root.querySelector('#mission-3d-marker')!;
    this.markerDotEl = root.querySelector('#marker-dot')!;
    this.markerLabelEl = root.querySelector('#marker-label')!;
    this.markerDistEl = root.querySelector('#marker-dist')!;
    this.toastEl = root.querySelector('#hud-toast')!;
    this.helpEl = root.querySelector('#hud-help')!;

    this.minimap = new MinimapRenderer(root.querySelector('#minimap-canvas')!, mapData);
    window.addEventListener('resize', () => this.minimap.resize());

    root.querySelector('#hud-cam-btn')!.addEventListener('click', callbacks.onToggleCamera);
    root.querySelector('#hud-clock-btn')!.addEventListener('click', callbacks.onCycleTime);
    root.querySelector('#hud-prompt-pill')!.addEventListener('click', callbacks.onInteract);
    root.querySelector('#hud-mute-btn')!.addEventListener('click', callbacks.onToggleMute);
    root.querySelector('#hud-quality-btn')!.addEventListener('click', callbacks.onCycleQuality);
    root.querySelector('#hud-help-btn')!.addEventListener('click', () => this.toggleHelp());
    root.querySelector('#help-close-btn')!.addEventListener('click', () => this.toggleHelp());

    this.toggleBtnEl.addEventListener('click', () => {
      this.drawerOpen = !this.drawerOpen;
      this.drawerEl.style.display = this.drawerOpen ? 'block' : 'none';
      this.toggleBtnEl.textContent = this.drawerOpen ? 'Missões & Locais ▴' : 'Missões & Locais ▾';
      if (this.drawerOpen) this.renderDrawerList(null);
    });

    root.querySelector('#tab-missions')!.addEventListener('click', () => {
      this.activeTab = 'missions';
      this.syncTabButtons();
      this.renderDrawerList(this.lastMissionKey.split('|')[0] || null);
    });
    root.querySelector('#tab-landmarks')!.addEventListener('click', () => {
      this.activeTab = 'landmarks';
      this.syncTabButtons();
      this.renderDrawerList(this.lastMissionKey.split('|')[0] || null);
    });
  }

  private syncTabButtons(): void {
    const mBtn = this.tabsEl.querySelector('#tab-missions')!;
    const lBtn = this.tabsEl.querySelector('#tab-landmarks')!;
    mBtn.classList.toggle('active', this.activeTab === 'missions');
    lBtn.classList.toggle('active', this.activeTab === 'landmarks');
  }

  public setMutedIcon(muted: boolean): void {
    this.muteBtnEl.textContent = muted ? '🔇' : '🔊';
  }

  public setQualityLabel(preset: QualityPreset): void {
    this.qualityLabelEl.textContent = QUALITY_LABELS[preset];
  }

  public toggleHelp(): void {
    this.helpEl.classList.toggle('open');
  }

  public showToast(msg: string): void {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('show');
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('show');
      this.toastTimer = null;
    }, 3400);
  }

  private renderDrawerList(activeMissionId: string | null): void {
    this.listEl.innerHTML = '';
    if (this.activeTab === 'missions') {
      for (const m of this.missions) {
        const isDone = this.completedMissionIds.has(m.id);
        const isActive = m.id === activeMissionId;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'landmark-row';
        if (isActive) btn.classList.add('active');
        if (isDone) btn.classList.add('done');
        btn.innerHTML = `
          <span class="landmark-row-left">
            <span class="landmark-dot" style="background:${isDone ? '#16a34a' : '#f59e0b'}"></span>
            <span class="landmark-row-name">${m.shortTitle}</span>
          </span>
          <span style="font-family:var(--font-mono);font-size:10px">${isDone ? '✓' : `R$ ${m.reward}`}</span>
        `;
        btn.addEventListener('click', () => {
          this.onStartMission(m.id);
          this.showToast(`🎯 Missão: ${m.title}`);
          this.renderDrawerList(m.id);
        });
        this.listEl.appendChild(btn);
      }

      if (activeMissionId) {
        const freeBtn = document.createElement('button');
        freeBtn.type = 'button';
        freeBtn.className = 'mode-free-btn';
        freeBtn.textContent = 'Ativar Modo Livre (Explorar)';
        freeBtn.addEventListener('click', () => {
          this.onStopMission();
          this.showToast('Modo Livre ativado');
          this.renderDrawerList(null);
        });
        this.listEl.appendChild(freeBtn);
      }
      return;
    }

    for (const lm of this.mapData.landmarks) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'landmark-row';
      if (lm.id === this.activeLandmarkId) btn.classList.add('active');
      if (this.discovered.has(lm.id)) btn.classList.add('done');
      btn.innerHTML = `
        <span class="landmark-row-left">
          <span class="landmark-dot" style="background:${lm.color}"></span>
          <span class="landmark-row-name">${lm.shortName}</span>
        </span>
        <span>${this.discovered.has(lm.id) ? '✓' : '→'}</span>
      `;
      btn.addEventListener('click', () => {
        this.activeLandmarkId = lm.id;
        this.onStopMission();
        this.renderDrawerList(null);
        this.showToast(`📍 GPS: ${lm.name}`);
      });
      this.listEl.appendChild(btn);
    }
  }

  public refreshDrawer(activeMissionId: string | null): void {
    if (this.drawerOpen) {
      this.renderDrawerList(activeMissionId);
    }
  }

  public update(
    px: number,
    pz: number,
    headingYaw: number,
    cameraMode: CameraMode,
    clockStr: string,
    loc: LocationInfo,
    vehicles: VehicleEntity[],
    activeVehicle: VehicleEntity | null,
    nearbyVehicle: VehicleEntity | null,
    gpsRoute: [number, number][] = [],
    gpsDistanceMeters = 0,
    trafficDots: MinimapTrafficDot[] = [],
    checkpoint: ActiveCheckpoint | null = null,
    markerProj: MarkerProjection | null = null
  ): LandmarkData | null {
    // Check landmark discovery (within 36m)
    let newlyDiscovered: LandmarkData | null = null;
    for (const lm of this.mapData.landmarks) {
      if (this.discovered.has(lm.id)) continue;
      const d = Math.hypot(px - lm.x, pz - lm.z);
      if (d < 36) {
        this.discovered.add(lm.id);
        this.money += 150;
        newlyDiscovered = lm;
      }
    }

    if (newlyDiscovered) {
      this.showToast(`📍 ${newlyDiscovered.name} (+R$ 150,00)`);
      if (this.activeLandmarkId === newlyDiscovered.id) {
        const next = this.mapData.landmarks.find((l) => !this.discovered.has(l.id));
        this.activeLandmarkId = next ? next.id : null;
      }
      if (this.drawerOpen) this.renderDrawerList(checkpoint?.missionId ?? null);
    }

    // Update Mission vs Free Exploration header
    const mKey = `${checkpoint?.missionId ?? ''}|${checkpoint?.stepIndex ?? -1}|${this.completedMissionIds.size}`;
    this.lastMissionKey = mKey;

    if (checkpoint) {
      this.tagEl.textContent = `FASE 3 • MISSÃO ${checkpoint.stepIndex + 1}/${checkpoint.totalSteps}`;
      this.progressEl.textContent = `${this.completedMissionIds.size}/${this.missions.length}`;
      this.titleEl.textContent = checkpoint.missionTitle;
      this.storyEl.style.display = 'block';
      this.storyEl.textContent = checkpoint.stepText;
      this.metaRowEl.style.display = 'flex';
      this.rewardEl.textContent = `R$ ${checkpoint.reward},00`;

      if (checkpoint.timerSeconds !== null) {
        this.timerEl.style.display = 'inline-block';
        const secs = Math.ceil(checkpoint.timerSeconds);
        const mm = Math.floor(secs / 60);
        const ss = secs % 60;
        this.timerEl.textContent = `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
        this.timerEl.classList.toggle('urgent', secs <= 20);
      } else {
        this.timerEl.style.display = 'none';
      }

      const dist = gpsDistanceMeters > 0
        ? Math.round(gpsDistanceMeters)
        : Math.round(Math.hypot(px - checkpoint.x, pz - checkpoint.z));
      this.targetNameEl.textContent = checkpoint.shortLabel;
      this.targetDistEl.textContent = gpsDistanceMeters > 0 ? `~${dist} m` : `${dist} m`;
    } else {
      const target =
        this.mapData.landmarks.find((l) => l.id === this.activeLandmarkId) ||
        this.mapData.landmarks.find((l) => !this.discovered.has(l.id)) ||
        this.mapData.landmarks[0];

      this.tagEl.textContent = 'MODO LIVRE • OSASCO';
      this.progressEl.textContent = `${this.discovered.size}/${this.mapData.landmarks.length}`;
      this.titleEl.textContent = 'Explore o Miolo de Osasco';
      this.storyEl.style.display = 'none';
      this.metaRowEl.style.display = 'none';
      if (this.discovered.size === this.mapData.landmarks.length && !this.activeLandmarkId) {
        this.targetNameEl.textContent = 'Todos visitados!';
        this.targetDistEl.textContent = '✓';
      } else if (target) {
        const dist = gpsDistanceMeters > 0
          ? Math.round(gpsDistanceMeters)
          : Math.round(Math.hypot(px - target.x, pz - target.z));
        this.targetNameEl.textContent = target.shortName;
        this.targetDistEl.textContent = gpsDistanceMeters > 0 ? `~${dist} m` : `${dist} m`;
      }
    }

    // 3D Projected Distance Marker
    if (markerProj && markerProj.visible) {
      this.markerEl.classList.add('visible');
      this.markerEl.classList.toggle('offscreen', markerProj.offscreen);
      this.markerEl.style.left = `${markerProj.x}px`;
      this.markerEl.style.top = `${markerProj.y}px`;
      this.markerEl.style.borderColor = markerProj.color;
      this.markerDotEl.style.background = markerProj.color;
      this.markerLabelEl.textContent = markerProj.label;
      this.markerDistEl.textContent = `${Math.round(markerProj.distMeters)} m`;
    } else {
      this.markerEl.classList.remove('visible');
    }

    // Clock & Money
    this.clockEl.textContent = clockStr;
    this.moneyEl.textContent = `R$ ${this.money.toFixed(2).replace('.', ',')}`;

    // Speedometer
    if (activeVehicle) {
      this.speedPillEl.classList.add('visible');
      this.speedNumEl.textContent = String(Math.round(Math.abs(activeVehicle.speed) * 3.6));
      this.promptPillEl.classList.add('visible');
      this.promptTextEl.textContent = 'Sair do carro';
    } else {
      this.speedPillEl.classList.remove('visible');
      if (nearbyVehicle) {
        this.promptPillEl.classList.add('visible');
        this.promptTextEl.textContent = `Entrar (${nearbyVehicle.label})`;
      } else {
        this.promptPillEl.classList.remove('visible');
      }
    }

    // Real street & neighborhood label
    this.streetNameEl.textContent = loc.streetName;
    this.streetNbEl.textContent = `${loc.neighborhood} • Osasco`;

    // Camera mode label
    this.camLabelEl.textContent = cameraMode === 'first' ? '1ª Pessoa' : '3ª Pessoa';

    // Update circular vector minimap with live A* GPS route, traffic & mission pin
    this.minimap.render(
      px,
      pz,
      headingYaw,
      vehicles,
      this.activeLandmarkId,
      this.discovered,
      gpsRoute,
      trafficDots,
      checkpoint ? { x: checkpoint.x, z: checkpoint.z, color: checkpoint.color } : null
    );

    return newlyDiscovered;
  }
}
