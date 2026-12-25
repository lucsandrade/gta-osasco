import { OsascoMapData, RoadData } from '../types/map';

interface ObbCollider {
  kind: 'obb';
  cx: number;
  cz: number;
  hw: number;
  hd: number;
  cos: number;
  sin: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface PolyEdgeCollider {
  kind: 'poly';
  pts: [number, number][];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

type Collider = ObbCollider | PolyEdgeCollider;

interface RoadSegEntry {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  name: string;
  roadType: string;
  isPedestrian: boolean;
}

export interface LocationInfo {
  streetName: string;
  neighborhood: string;
  roadType: string;
}

export class WorldIndex {
  private readonly cellSize = 25;
  private colliderGrid = new Map<string, Collider[]>();
  private roadGrid = new Map<string, RoadSegEntry[]>();
  private neighborhoods: OsascoMapData['neighborhoods'];
  public readonly bounds: OsascoMapData['meta']['bounds'];

  constructor(mapData: OsascoMapData) {
    this.neighborhoods = mapData.neighborhoods;
    this.bounds = mapData.meta.bounds;

    // Index buildings
    for (const b of mapData.buildings) {
      if (b.kind === 'obb') {
        const cos = Math.cos(b.angle);
        const sin = Math.sin(b.angle);
        const hw = b.w * 0.5;
        const hd = b.d * 0.5;
        const rad = Math.hypot(hw, hd);
        const col: ObbCollider = {
          kind: 'obb',
          cx: b.x,
          cz: b.z,
          hw,
          hd,
          cos,
          sin,
          minX: b.x - rad,
          maxX: b.x + rad,
          minZ: b.z - rad,
          maxZ: b.z + rad,
        };
        this.insertIntoGrid(this.colliderGrid, col.minX, col.minZ, col.maxX, col.maxZ, col);
      } else {
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        for (const [px, pz] of b.points) {
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (pz < minZ) minZ = pz;
          if (pz > maxZ) maxZ = pz;
        }
        const col: PolyEdgeCollider = { kind: 'poly', pts: b.points, minX, maxX, minZ, maxZ };
        this.insertIntoGrid(this.colliderGrid, minX, minZ, maxX, maxZ, col);
      }
    }

    // Index roads for live street-name lookup
    for (const r of mapData.roads) {
      this.indexRoad(r);
    }
  }

  private indexRoad(r: RoadData): void {
    const pad = 28;
    for (let i = 0; i < r.points.length - 1; i++) {
      const [ax, az] = r.points[i];
      const [bx, bz] = r.points[i + 1];
      const entry: RoadSegEntry = {
        ax,
        az,
        bx,
        bz,
        name: r.name,
        roadType: r.type,
        isPedestrian: r.isPedestrian,
      };
      this.insertIntoGrid(
        this.roadGrid,
        Math.min(ax, bx) - pad,
        Math.min(az, bz) - pad,
        Math.max(ax, bx) + pad,
        Math.max(az, bz) + pad,
        entry
      );
    }
  }

  private insertIntoGrid<T>(
    grid: Map<string, T[]>,
    minX: number,
    minZ: number,
    maxX: number,
    maxZ: number,
    item: T
  ): void {
    const x0 = Math.floor(minX / this.cellSize);
    const x1 = Math.floor(maxX / this.cellSize);
    const z0 = Math.floor(minZ / this.cellSize);
    const z1 = Math.floor(maxZ / this.cellSize);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const key = `${ix},${iz}`;
        let list = grid.get(key);
        if (!list) {
          list = [];
          grid.set(key, list);
        }
        list.push(item);
      }
    }
  }

  public resolveCircleCollision(x: number, z: number, radius: number): { x: number; z: number; hit: boolean } {
    let rx = Math.max(this.bounds.minX + 12, Math.min(this.bounds.maxX - 12, x));
    let rz = Math.max(this.bounds.minZ + 12, Math.min(this.bounds.maxZ - 12, z));
    let hit = rx !== x || rz !== z;

    const x0 = Math.floor((rx - radius) / this.cellSize);
    const x1 = Math.floor((rx + radius) / this.cellSize);
    const z0 = Math.floor((rz - radius) / this.cellSize);
    const z1 = Math.floor((rz + radius) / this.cellSize);
    const seen = new Set<Collider>();

    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const bucket = this.colliderGrid.get(`${ix},${iz}`);
        if (!bucket) continue;
        for (const col of bucket) {
          if (seen.has(col)) continue;
          seen.add(col);
          if (rx + radius < col.minX || rx - radius > col.maxX || rz + radius < col.minZ || rz - radius > col.maxZ) {
            continue;
          }

          if (col.kind === 'obb') {
            const dx = rx - col.cx;
            const dz = rz - col.cz;
            // Transform into OBB local frame
            const lx = dx * col.cos + dz * col.sin;
            const lz = -dx * col.sin + dz * col.cos;

            const clampedX = Math.max(-col.hw, Math.min(col.hw, lx));
            const clampedZ = Math.max(-col.hd, Math.min(col.hd, lz));
            let ex = lx - clampedX;
            let ez = lz - clampedZ;
            const dSq = ex * ex + ez * ez;

            if (dSq < radius * radius) {
              hit = true;
              if (dSq > 1e-6) {
                const d = Math.sqrt(dSq);
                const push = radius - d;
                ex /= d;
                ez /= d;
                // Transform push back to world
                rx += (ex * col.cos - ez * col.sin) * push;
                rz += (ex * col.sin + ez * col.cos) * push;
              } else {
                // Inside box: eject along shallowest axis
                const penX = col.hw - Math.abs(lx) + radius;
                const penZ = col.hd - Math.abs(lz) + radius;
                if (penX < penZ) {
                  const s = lx >= 0 ? penX : -penX;
                  rx += s * col.cos;
                  rz += s * col.sin;
                } else {
                  const s = lz >= 0 ? penZ : -penZ;
                  rx += -s * col.sin;
                  rz += s * col.cos;
                }
              }
            }
          } else {
            // Polygon edge push-out
            const pts = col.pts;
            for (let i = 0; i < pts.length; i++) {
              const [ax, az] = pts[i];
              const [bx, bz] = pts[(i + 1) % pts.length];
              const vx = bx - ax;
              const vz = bz - az;
              const lenSq = vx * vx + vz * vz;
              if (lenSq < 1e-6) continue;
              let t = ((rx - ax) * vx + (rz - az) * vz) / lenSq;
              if (t < 0) t = 0;
              else if (t > 1) t = 1;
              const cx = ax + vx * t;
              const cz = az + vz * t;
              const dx = rx - cx;
              const dz = rz - cz;
              const dSq = dx * dx + dz * dz;
              if (dSq < radius * radius && dSq > 1e-8) {
                hit = true;
                const d = Math.sqrt(dSq);
                const push = radius - d;
                rx += (dx / d) * push;
                rz += (dz / d) * push;
              }
            }
          }
        }
      }
    }

    return { x: rx, z: rz, hit };
  }

  public getLocationInfo(x: number, z: number): LocationInfo {
    const ix = Math.floor(x / this.cellSize);
    const iz = Math.floor(z / this.cellSize);

    let bestDistSq = Infinity;
    let bestName = 'Centro de Osasco';
    let bestType = 'local';

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const bucket = this.roadGrid.get(`${ix + dx},${iz + dz}`);
        if (!bucket) continue;
        for (const seg of bucket) {
          const vx = seg.bx - seg.ax;
          const vz = seg.bz - seg.az;
          const lenSq = vx * vx + vz * vz;
          let t = lenSq > 1e-6 ? ((x - seg.ax) * vx + (z - seg.az) * vz) / lenSq : 0;
          if (t < 0) t = 0;
          else if (t > 1) t = 1;
          const cx = seg.ax + vx * t;
          const cz = seg.az + vz * t;
          const dSq = (x - cx) * (x - cx) + (z - cz) * (z - cz);
          // Slightly prefer named roads over generic placeholders
          const weight = seg.name === 'Rua Local' || seg.name === 'Via de Pedestres' ? 1.65 : 1.0;
          if (dSq * weight < bestDistSq) {
            bestDistSq = dSq * weight;
            bestName = seg.name;
            bestType = seg.roadType;
          }
        }
      }
    }

    let neighborhood = 'Centro';
    let bestNbDist = Infinity;
    for (const nb of this.neighborhoods) {
      const d = Math.hypot(x - nb.x, z - nb.z);
      if (d < bestNbDist) {
        bestNbDist = d;
        neighborhood = nb.name;
      }
    }

    return {
      streetName: bestName,
      neighborhood,
      roadType: bestType,
    };
  }
}
