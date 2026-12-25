import * as THREE from 'three';
import './style.css';
import { OsascoMapData } from './types/map';
import { Engine } from './core/Engine';
import { InputManager } from './core/InputManager';
import { CameraController } from './core/CameraController';
import { TextureFactory } from './world/TextureFactory';
import { DayNightSystem } from './world/DayNightSystem';
import { buildRoadsAndGround } from './world/RoadBuilder';
import { buildBuildings } from './world/BuildingBuilder';
import { buildLandmarks } from './world/LandmarkBuilder';
import { buildStreetProps } from './world/PropsBuilder';
import { WorldIndex } from './world/WorldIndex';
import { RoadGraph } from './world/RoadGraph';
import { TrafficLightSystem } from './world/TrafficLightSystem';
import { PlayerController } from './entities/PlayerController';
import { VehicleManager } from './entities/VehicleManager';
import { TrafficSystem } from './entities/TrafficSystem';
import { PedestrianSystem } from './entities/PedestrianSystem';
import { MissionSystem } from './gameplay/MissionSystem';
import { AudioSystem } from './audio/AudioSystem';
import { HudManager, MarkerProjection } from './ui/HudManager';
import { TouchControls } from './ui/TouchControls';

function setLoading(pct: number, text: string): void {
  const bar = document.getElementById('loading-progress');
  const status = document.getElementById('loading-status');
  if (bar) bar.style.width = `${pct}%`;
  if (status) status.textContent = text;
}

const QUALITY_LABELS = { low: 'Baixa', medium: 'Média', high: 'Alta' } as const;

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const hudRoot = document.getElementById('hud-root') as HTMLElement;
  const touchRoot = document.getElementById('touch-root') as HTMLElement;
  const loadingScreen = document.getElementById('loading-screen') as HTMLElement;

  setLoading(22, 'Carregando traçado real de Osasco (OSM)…');
  const resp = await fetch('./data/osasco-map.json');
  if (!resp.ok) throw new Error(`Falha ao carregar mapa: HTTP ${resp.status}`);
  const mapData: OsascoMapData = await resp.json();

  setLoading(46, 'Montando iluminação, texturas e quarteirões…');
  const engine = new Engine(canvas);
  const input = new InputManager(canvas);
  const audio = new AudioSystem();
  const textures = new TextureFactory(engine.renderer.capabilities.getMaxAnisotropy());
  const dayNight = new DayNightSystem(engine.scene, engine.isMobile);
  const worldIndex = new WorldIndex(mapData);

  const roadsGroup = buildRoadsAndGround(mapData, textures);
  engine.scene.add(roadsGroup);

  setLoading(68, 'Erguendo fachadas comerciais e marcos icônicos…');
  const buildingsGroup = buildBuildings(mapData, textures, dayNight);
  engine.scene.add(buildingsGroup);

  const { group: landmarksGroup, visuals: landmarkVisuals } = buildLandmarks(mapData, textures);
  engine.scene.add(landmarksGroup);

  const { group: propsGroup, lampHeadMat, lampPoolMat, lampPositions } = buildStreetProps(mapData, textures);
  engine.scene.add(propsGroup);
  dayNight.setLampPositions(lampPositions);

  const roadGraph = new RoadGraph(mapData);
  const trafficLights = new TrafficLightSystem(mapData);
  engine.scene.add(trafficLights.group);

  setLoading(86, 'Ativando trânsito, pedestres, missões e áudio…');
  const player = new PlayerController(mapData.spawnPoint);
  engine.scene.add(player.group);

  const vehicles = new VehicleManager(mapData);
  engine.scene.add(vehicles.group);

  const traffic = new TrafficSystem(
    roadGraph,
    engine.isMobile,
    mapData.spawnPoint.x,
    mapData.spawnPoint.z
  );
  engine.scene.add(traffic.group);

  const pedestrians = new PedestrianSystem(
    roadGraph,
    engine.isMobile,
    mapData.spawnPoint.x,
    mapData.spawnPoint.z
  );
  engine.scene.add(pedestrians.group);

  const missions = new MissionSystem(mapData, worldIndex);
  engine.scene.add(missions.group);

  const cameraCtrl = new CameraController(engine.camera, mapData.spawnPoint.rotY);
  const touchCtrl = new TouchControls(touchRoot, input, engine.isMobile);

  const hud = new HudManager(
    hudRoot,
    mapData,
    missions.missions,
    missions.completedIds,
    engine.quality,
    audio.muted,
    {
      onToggleCamera: () => input.triggerToggleCamera(),
      onCycleTime: () => input.triggerCycleTime(),
      onInteract: () => input.triggerInteract(),
      onToggleMute: () => input.triggerToggleMute(),
      onCycleQuality: () => {
        const next = engine.cycleQuality();
        hud.setQualityLabel(next);
        hud.showToast(`Qualidade gráfica: ${QUALITY_LABELS[next]}`);
      },
      onStartMission: (id: string) => {
        missions.startMission(id);
        gpsTimer = 1;
      },
      onStopMission: () => {
        missions.stopMission();
        gpsTimer = 1;
      },
    }
  );

  let gpsRoute: [number, number][] = [];
  let gpsDistanceMeters = 0;
  let gpsTimer = 0.5;
  let lastGpsTargetKey = '';
  const projVec = new THREE.Vector3();

  // Expose light debug handle for automated browser verification
  (window as unknown as Record<string, unknown>).__GTA_OSASCO__ = {
    getState: () => ({
      player: { x: player.position.x, y: player.position.y, z: player.position.z },
      inVehicle: player.inVehicle,
      vehicleSpeed: vehicles.activeVehicle?.speed ?? 0,
      cameraMode: cameraCtrl.mode,
      timeHours: dayNight.timeHours,
      discovered: Array.from(hud.discovered),
      money: hud.money,
      activeMission: missions.activeMissionId,
      missionStep: missions.stepIndex,
      completedMissions: Array.from(missions.completedIds),
      quality: engine.quality,
      muted: audio.muted,
      trafficCount: traffic.count,
      pedestrianCount: pedestrians.count,
      trafficLightsCount: trafficLights.signals.length,
      gpsRoutePoints: gpsRoute.length,
      gpsDistanceMeters: Math.round(gpsDistanceMeters),
      landmarks: mapData.landmarks.map((l) => ({ id: l.id, x: l.x, z: l.z })),
      vehicles: vehicles.vehicles.map((v) => ({ id: v.id, x: v.position.x, z: v.position.z, label: v.label })),
    }),
  };

  setLoading(100, 'Pronto! Bem-vindo a Osasco.');
  window.setTimeout(() => loadingScreen.classList.add('hidden'), 180);

  let animTime = 0;
  let hudTick = 0;

  engine.start((dt) => {
    animTime += dt;
    input.update();

    if (input.consumeToggleCamera()) {
      const m = cameraCtrl.toggleMode();
      hud.showToast(m === 'first' ? 'Câmera: 1ª Pessoa' : 'Câmera: 3ª Pessoa');
    }
    if (input.consumeCycleTime()) {
      dayNight.cycleTimeOfDay();
    }
    if (input.consumeToggleHelp()) {
      hud.toggleHelp();
    }
    if (input.consumeToggleMute()) {
      const muted = audio.toggleMute();
      hud.setMutedIcon(muted);
      hud.showToast(muted ? '🔇 Som silenciado' : '🔊 Som ativado');
    }
    if (input.consumeHorn() && vehicles.activeVehicle) {
      audio.playHorn();
    }

    if (input.consumeInteract()) {
      if (vehicles.activeVehicle) {
        const exitRot = vehicles.activeVehicle.rotY;
        const exitPos = vehicles.exit(worldIndex);
        if (exitPos) {
          player.position.copy(exitPos);
          player.rotY = exitRot;
        }
        player.inVehicle = false;
        player.setVisible(cameraCtrl.mode === 'third');
        touchCtrl.setDrivingMode(false);
        audio.playDoor();
        hud.showToast('Você saiu do carro');
      } else {
        const nearest = vehicles.findNearest(player.position, 4.8);
        if (nearest) {
          vehicles.enter(nearest);
          player.inVehicle = true;
          touchCtrl.setDrivingMode(true);
          audio.playDoor();
          hud.showToast(`Dirigindo: ${nearest.label}`);
        }
      }
    }

    player.update(dt, input, worldIndex, cameraCtrl.yaw);
    vehicles.update(dt, input, worldIndex, dayNight);

    // Smoothly bump/slide player and driven vehicle against live AI traffic
    const activeV = vehicles.activeVehicle;
    if (activeV) {
      const col = traffic.resolveEntityCollision(activeV.position.x, activeV.position.z, 1.3);
      if (col.hit) {
        activeV.position.x = col.x;
        activeV.position.z = col.z;
        activeV.speed *= 0.65;
      }
      player.position.copy(activeV.position);
    } else {
      const col = traffic.resolveEntityCollision(player.position.x, player.position.z, 0.55);
      if (col.hit) {
        player.position.x = col.x;
        player.position.z = col.z;
        player.group.position.copy(player.position);
      }
    }

    const focusPos = activeV ? activeV.position : player.position;
    trafficLights.update(dt);
    traffic.update(
      dt,
      focusPos.x,
      focusPos.z,
      player.position.x,
      player.position.z,
      player.inVehicle,
      trafficLights,
      dayNight
    );
    pedestrians.update(dt, focusPos.x, focusPos.z, player.position.x, player.position.z, trafficLights);

    // Missions update
    const mEvent = missions.update(dt, focusPos.x, focusPos.z);
    if (mEvent) {
      if (mEvent.rewardEarned > 0) {
        hud.money += mEvent.rewardEarned;
      }
      hud.showToast(mEvent.message);
      if (mEvent.type === 'mission_complete') {
        audio.playMissionComplete();
      } else {
        audio.playCheckpoint();
      }
      hud.refreshDrawer(missions.activeMissionId);
      gpsTimer = 1;
    }

    // Audio synth update
    audio.update(
      dt,
      Boolean(activeV),
      activeV?.speed ?? 0,
      player.isMoving,
      input.sprint,
      player.isGrounded
    );

    cameraCtrl.update(dt, input, player, activeV);
    dayNight.update(dt, focusPos);
    lampHeadMat.emissiveIntensity = 0.25 + dayNight.isNightFactor * 2.1;
    lampPoolMat.opacity = dayNight.isNightFactor * 0.56;

    // Recompute real A* GPS route (targets active mission checkpoint first, else landmark)
    const checkpoint = missions.getActiveCheckpoint();
    const targetPos = checkpoint
      ? { x: checkpoint.x, z: checkpoint.z, key: `m:${checkpoint.missionId}:${checkpoint.stepIndex}` }
      : (() => {
          const lm = mapData.landmarks.find((l) => l.id === hud.activeLandmarkId);
          return lm ? { x: lm.x, z: lm.z, key: `l:${lm.id}` } : null;
        })();

    gpsTimer += dt;
    if (targetPos && (gpsTimer >= 0.45 || targetPos.key !== lastGpsTargetKey)) {
      gpsTimer = 0;
      lastGpsTargetKey = targetPos.key;
      const res = roadGraph.findRoute(focusPos.x, focusPos.z, targetPos.x, targetPos.z);
      gpsRoute = res.points;
      gpsDistanceMeters = res.distanceMeters;
    } else if (!targetPos) {
      gpsRoute = [];
      gpsDistanceMeters = 0;
    }

    // Subtle landmark beacon animation
    for (let i = 0; i < landmarkVisuals.length; i++) {
      const lv = landmarkVisuals[i];
      const pulse = 1 + Math.sin(animTime * 2.4 + i) * 0.14;
      lv.ring.scale.set(pulse, pulse, 1);
      const isActive = !checkpoint && lv.data.id === hud.activeLandmarkId;
      (lv.beam.material as { opacity: number }).opacity = isActive ? 0.24 : 0.06;
      (lv.ring.material as { opacity: number }).opacity = hud.discovered.has(lv.data.id) ? 0.22 : 0.6;
    }

    // Project active mission checkpoint into 2D screen space for floating distance pill
    let markerProj: MarkerProjection | null = null;
    if (checkpoint) {
      projVec.set(checkpoint.x, 5.8, checkpoint.z);
      projVec.project(engine.camera);
      const w = window.innerWidth;
      const h = window.innerHeight;
      const behind = projVec.z > 1;
      let sx = ((behind ? -projVec.x : projVec.x) * 0.5 + 0.5) * w;
      let sy = ((- (behind ? -projVec.y : projVec.y)) * 0.5 + 0.5) * h;
      const offscreen = behind || sx < 78 || sx > w - 78 || sy < 72 || sy > h - 82;
      sx = Math.max(78, Math.min(w - 78, sx));
      sy = Math.max(72, Math.min(h - 82, sy));
      // Keep floating distance marker clear of the top-left mission card
      if (sx < 320 && sy < 238) {
        sy = 252;
      }
      markerProj = {
        visible: true,
        x: sx,
        y: sy,
        offscreen,
        label: checkpoint.shortLabel,
        distMeters: Math.hypot(focusPos.x - checkpoint.x, focusPos.z - checkpoint.z),
        color: checkpoint.color,
      };
    }

    // Update HUD & minimap cleanly (~30fps throttle for DOM/canvas crispness)
    hudTick += dt;
    if (hudTick >= 0.032) {
      hudTick = 0;
      const nearby = activeV ? null : vehicles.findNearest(player.position, 4.8);
      const loc = worldIndex.getLocationInfo(focusPos.x, focusPos.z);
      const discoveredLm = hud.update(
        focusPos.x,
        focusPos.z,
        cameraCtrl.yaw,
        cameraCtrl.mode,
        dayNight.getClockString(),
        loc,
        vehicles.vehicles,
        activeV,
        nearby,
        gpsRoute,
        gpsDistanceMeters,
        traffic.getMinimapDots(),
        checkpoint,
        markerProj
      );
      if (discoveredLm) {
        audio.playCheckpoint();
      }
    }
  });
}

bootstrap().catch((err) => {
  console.error('[GTA Osasco] Boot error:', err);
  setLoading(100, `Erro ao iniciar: ${err.message}`);
});
