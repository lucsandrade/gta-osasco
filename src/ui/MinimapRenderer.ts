import { LandmarkData, OsascoMapData } from '../types/map';
import { VehicleEntity } from '../entities/VehicleManager';
import { MinimapTrafficDot } from '../entities/TrafficSystem';

export class MinimapRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private mapData: OsascoMapData;
  private readonly viewRadiusMeters = 240;

  constructor(canvas: HTMLCanvasElement, mapData: OsascoMapData) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.mapData = mapData;
    this.resize();
  }

  public resize(): void {
    const size = this.canvas.clientWidth || 156;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(size * dpr);
    this.canvas.height = Math.round(size * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public render(
    px: number,
    pz: number,
    headingYaw: number,
    vehicles: VehicleEntity[],
    activeLandmarkId: string | null,
    discovered: Set<string>,
    gpsRoute: [number, number][] = [],
    trafficDots: MinimapTrafficDot[] = [],
    missionPin: { x: number; z: number; color: string } | null = null
  ): void {
    const size = this.canvas.clientWidth || 156;
    const half = size * 0.5;
    const scale = half / this.viewRadiusMeters;
    const ctx = this.ctx;

    ctx.clearRect(0, 0, size, size);

    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, half - 1, 0, Math.PI * 2);
    ctx.clip();

    // Clean light urban map background
    ctx.fillStyle = '#e7e2d8';
    ctx.fillRect(0, 0, size, size);

    ctx.save();
    ctx.translate(half, half);
    // Rotate map so player's forward look direction points UP
    ctx.rotate(headingYaw);

    // 1. Parks & plazas
    for (const pk of this.mapData.parks) {
      if (pk.points.length < 3) continue;
      ctx.beginPath();
      pk.points.forEach(([x, z], idx) => {
        const rx = (x - px) * scale;
        const ry = (z - pz) * scale;
        if (idx === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      });
      ctx.closePath();
      ctx.fillStyle = pk.kind === 'plaza' ? '#ded5c5' : '#b7d4a5';
      ctx.fill();
    }

    // 2. Real OSM railways
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    for (const rw of this.mapData.railways) {
      if (rw.type !== 'rail') continue;
      ctx.beginPath();
      rw.points.forEach(([x, z], idx) => {
        const rx = (x - px) * scale;
        const ry = (z - pz) * scale;
        if (idx === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      });
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // 3. Real OSM roads
    const cull = this.viewRadiusMeters + 120;
    for (const r of this.mapData.roads) {
      const first = r.points[0];
      if (Math.abs(first[0] - px) > cull * 2 && Math.abs(first[1] - pz) > cull * 2) continue;
      ctx.beginPath();
      r.points.forEach(([x, z], idx) => {
        const rx = (x - px) * scale;
        const ry = (z - pz) * scale;
        if (idx === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      });
      if (r.isPedestrian) {
        ctx.strokeStyle = '#ea8a4a';
        ctx.lineWidth = Math.max(2.6, r.width * scale);
      } else if (r.type === 'primary' || r.type === 'trunk') {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(3.6, r.width * scale * 0.9);
      } else if (r.type === 'secondary' || r.type === 'tertiary') {
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = Math.max(2.4, r.width * scale * 0.85);
      } else {
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = Math.max(1.3, r.width * scale * 0.72);
      }
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }

    // 3b. Real A* GPS route polyline along Osasco streets (amber for missions, blue for free exploration)
    if (gpsRoute.length >= 2) {
      ctx.beginPath();
      gpsRoute.forEach(([x, z], idx) => {
        const rx = (x - px) * scale;
        const ry = (z - pz) * scale;
        if (idx === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      });
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (missionPin) {
        ctx.strokeStyle = '#b45309';
        ctx.lineWidth = 5.8;
        ctx.stroke();
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.8;
        ctx.stroke();
      } else {
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 5.5;
        ctx.stroke();
        ctx.strokeStyle = '#7dd3fc';
        ctx.lineWidth = 2.6;
        ctx.stroke();
      }
    }

    // 4. Live AI traffic dots (cars subtle gray, Osasco buses crisp blue pills)
    for (let i = 0; i < trafficDots.length; i++) {
      const td = trafficDots[i];
      const rx = (td.x - px) * scale;
      const ry = (td.z - pz) * scale;
      if (Math.hypot(rx, ry) > half - 4) continue;
      ctx.beginPath();
      if (td.isBus) {
        ctx.arc(rx, ry, 2.8, 0, Math.PI * 2);
        ctx.fillStyle = '#0284c7';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      } else {
        ctx.arc(rx, ry, 1.9, 0, Math.PI * 2);
        ctx.fillStyle = '#475569';
        ctx.fill();
      }
    }

    // 4b. Nearby drivable player vehicles (highlighted with crisp amber outline)
    for (const v of vehicles) {
      const rx = (v.position.x - px) * scale;
      const ry = (v.position.z - pz) * scale;
      if (Math.hypot(rx, ry) > half - 4) continue;
      ctx.beginPath();
      ctx.arc(rx, ry, 3.3, 0, Math.PI * 2);
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // 5. Landmarks (clamped to rim if outside minimap radius so active target is always guided!)
    for (const lm of this.mapData.landmarks as LandmarkData[]) {
      let rx = (lm.x - px) * scale;
      let ry = (lm.z - pz) * scale;
      const dist = Math.hypot(rx, ry);
      const isTarget = lm.id === activeLandmarkId;
      const maxR = half - 10;
      if (dist > maxR) {
        if (!isTarget) continue;
        rx = (rx / dist) * maxR;
        ry = (ry / dist) * maxR;
      }

      if (isTarget) {
        ctx.beginPath();
        ctx.arc(rx, ry, 7, 0, Math.PI * 2);
        ctx.strokeStyle = lm.color;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(rx, ry, isTarget ? 4.2 : 3.2, 0, Math.PI * 2);
      ctx.fillStyle = discovered.has(lm.id) ? '#16a34a' : lm.color;
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // 5b. Active mission checkpoint pin (clamped to rim if outside minimap)
    if (missionPin) {
      let mx = (missionPin.x - px) * scale;
      let my = (missionPin.z - pz) * scale;
      const md = Math.hypot(mx, my);
      const maxR = half - 11;
      if (md > maxR) {
        mx = (mx / md) * maxR;
        my = (my / md) * maxR;
      }
      ctx.beginPath();
      ctx.arc(mx, my, 8.2, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(mx, my, 5.2, 0, Math.PI * 2);
      ctx.fillStyle = missionPin.color;
      ctx.fill();
    }

    // North indicator orbiting the edge
    const nx = Math.sin(0) * (half - 11);
    const ny = -Math.cos(0) * (half - 11);
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(nx, ny, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(nx, ny);
    ctx.rotate(-headingYaw);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 9px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', 0, 0.5);
    ctx.restore();

    ctx.restore(); // unrotate

    // 6. Player chevron at center pointing UP
    ctx.save();
    ctx.translate(half, half);
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-6, 6);
    ctx.closePath();
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();

    ctx.restore(); // unclip
  }
}
