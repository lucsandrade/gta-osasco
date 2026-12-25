import { OsascoMapData } from '../types/map';

export interface GraphNode {
  id: number;
  x: number;
  z: number;
  outVehicleEdges: number[];
  allNavEdges: number[];
}

export interface VehicleEdge {
  id: number;
  from: number;
  to: number;
  points: [number, number][];
  cumDist: number[];
  length: number;
  width: number;
  oneway: boolean;
  isMajor: boolean;
  roadName: string;
  laneOffset: number;
}

export interface NavEdge {
  id: number;
  from: number;
  to: number;
  points: [number, number][];
  cost: number;
  length: number;
}

export interface WalkSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  dirX: number;
  dirZ: number;
  length: number;
  isPromenade: boolean;
  halfSpan: number;
}

export interface SampledPose {
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  rotY: number;
}

export interface RouteResult {
  points: [number, number][];
  distanceMeters: number;
}

class MinHeap {
  private data: Array<{ node: number; f: number }> = [];

  get size(): number {
    return this.data.length;
  }

  push(node: number, f: number): void {
    this.data.push({ node, f });
    let i = this.data.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.data[p].f <= this.data[i].f) break;
      const tmp = this.data[p];
      this.data[p] = this.data[i];
      this.data[i] = tmp;
      i = p;
    }
  }

  pop(): { node: number; f: number } | undefined {
    const top = this.data[0];
    const last = this.data.pop();
    if (this.data.length > 0 && last) {
      this.data[0] = last;
      let i = 0;
      const n = this.data.length;
      while (true) {
        let best = i;
        const l = i * 2 + 1;
        const r = l + 1;
        if (l < n && this.data[l].f < this.data[best].f) best = l;
        if (r < n && this.data[r].f < this.data[best].f) best = r;
        if (best === i) break;
        const tmp = this.data[i];
        this.data[i] = this.data[best];
        this.data[best] = tmp;
        i = best;
      }
    }
    return top;
  }
}

function buildCumDist(pts: [number, number][]): { cumDist: number[]; length: number } {
  const cumDist: number[] = [0];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    cumDist.push(total);
  }
  return { cumDist, length: total };
}

export class RoadGraph {
  public readonly nodes: GraphNode[] = [];
  public readonly vehicleEdges: VehicleEdge[] = [];
  public readonly navEdges: NavEdge[] = [];
  public readonly walkSegments: WalkSegment[] = [];
  public readonly promenadeSegments: WalkSegment[] = [];
  public readonly majorVehicleEdges: VehicleEdge[] = [];

  private readonly snapCellSize = 4.0;
  private nodeBuckets = new Map<string, number[]>();

  constructor(mapData: OsascoMapData) {
    for (const r of mapData.roads) {
      if (r.points.length < 2) continue;

      const isMajor =
        r.type === 'primary' ||
        r.type === 'trunk' ||
        r.type === 'secondary';
      const isDrivable = !r.isPedestrian && r.type !== 'service' && !r.type.endsWith('_link');
      const isLink = r.type.endsWith('_link');

      const startId = this.getOrCreateNode(r.points[0][0], r.points[0][1]);
      const endId = this.getOrCreateNode(
        r.points[r.points.length - 1][0],
        r.points[r.points.length - 1][1]
      );

      if (startId !== endId) {
        const { cumDist, length } = buildCumDist(r.points);
        if (length >= 2.0) {
          // Unified bidirectional nav edges (for A* GPS routing on foot & by car)
          const navWeight = r.isPedestrian ? 0.92 : isMajor ? 0.88 : r.type === 'tertiary' ? 0.96 : 1.05;
          const navFwdId = this.navEdges.length;
          this.navEdges.push({
            id: navFwdId,
            from: startId,
            to: endId,
            points: r.points,
            cost: length * navWeight,
            length,
          });
          this.nodes[startId].allNavEdges.push(navFwdId);

          const revPts = [...r.points].reverse() as [number, number][];
          const navRevId = this.navEdges.length;
          this.navEdges.push({
            id: navRevId,
            from: endId,
            to: startId,
            points: revPts,
            cost: length * navWeight,
            length,
          });
          this.nodes[endId].allNavEdges.push(navRevId);

          // Directed vehicle edges following real OSM oneway & two-way streets
          if ((isDrivable || isLink) && length >= 6.0 && r.width >= 6.0) {
            const laneOffset = r.oneway ? 0 : Math.min(2.0, r.width * 0.24);
            const fwdEdge: VehicleEdge = {
              id: this.vehicleEdges.length,
              from: startId,
              to: endId,
              points: r.points,
              cumDist,
              length,
              width: r.width,
              oneway: r.oneway,
              isMajor,
              roadName: r.name,
              laneOffset,
            };
            this.vehicleEdges.push(fwdEdge);
            this.nodes[startId].outVehicleEdges.push(fwdEdge.id);
            if (isMajor) this.majorVehicleEdges.push(fwdEdge);

            if (!r.oneway) {
              const revMeta = buildCumDist(revPts);
              const revEdge: VehicleEdge = {
                id: this.vehicleEdges.length,
                from: endId,
                to: startId,
                points: revPts,
                cumDist: revMeta.cumDist,
                length: revMeta.length,
                width: r.width,
                oneway: false,
                isMajor,
                roadName: r.name,
                laneOffset,
              };
              this.vehicleEdges.push(revEdge);
              this.nodes[endId].outVehicleEdges.push(revEdge.id);
              if (isMajor) this.majorVehicleEdges.push(revEdge);
            }
          }
        }
      }

      // Pedestrian walk segments: Calçadão promenade + sidewalks flanking streets
      if (r.isPedestrian) {
        for (let i = 0; i < r.points.length - 1; i++) {
          const [ax, az] = r.points[i];
          const [bx, bz] = r.points[i + 1];
          const dx = bx - ax;
          const dz = bz - az;
          const len = Math.hypot(dx, dz);
          if (len < 6) continue;
          const seg: WalkSegment = {
            ax,
            az,
            bx,
            bz,
            dirX: dx / len,
            dirZ: dz / len,
            length: len,
            isPromenade: true,
            halfSpan: Math.min(3.2, r.width * 0.36),
          };
          this.promenadeSegments.push(seg);
        }
      } else if (
        r.type === 'primary' ||
        r.type === 'secondary' ||
        r.type === 'tertiary' ||
        r.type === 'residential'
      ) {
        const hw = r.width * 0.5;
        const offset = hw + 1.35;
        for (let i = 0; i < r.points.length - 1; i++) {
          const [ax, az] = r.points[i];
          const [bx, bz] = r.points[i + 1];
          const dx = bx - ax;
          const dz = bz - az;
          const len = Math.hypot(dx, dz);
          if (len < 12) continue;
          const dirX = dx / len;
          const dirZ = dz / len;
          // Perpendicular normal
          const nx = -dirZ;
          const nz = dirX;
          for (const side of [-1, 1]) {
            this.walkSegments.push({
              ax: ax + nx * side * offset,
              az: az + nz * side * offset,
              bx: bx + nx * side * offset,
              bz: bz + nz * side * offset,
              dirX,
              dirZ,
              length: len,
              isPromenade: false,
              halfSpan: 0.45,
            });
          }
        }
      }
    }
  }

  private getOrCreateNode(x: number, z: number): number {
    const cx = Math.floor(x / this.snapCellSize);
    const cz = Math.floor(z / this.snapCellSize);
    const snapDistSq = 3.0 * 3.0;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const bucket = this.nodeBuckets.get(`${cx + dx},${cz + dz}`);
        if (!bucket) continue;
        for (const id of bucket) {
          const n = this.nodes[id];
          const ex = n.x - x;
          const ez = n.z - z;
          if (ex * ex + ez * ez <= snapDistSq) {
            return id;
          }
        }
      }
    }

    const id = this.nodes.length;
    this.nodes.push({ id, x, z, outVehicleEdges: [], allNavEdges: [] });
    const key = `${cx},${cz}`;
    let b = this.nodeBuckets.get(key);
    if (!b) {
      b = [];
      this.nodeBuckets.set(key, b);
    }
    b.push(id);
    return id;
  }

  /**
   * Samples world position and forward direction along a VehicleEdge, offset
   * strictly to the right-hand lane (`right = (-dirZ, dirX)` in +Y-up world).
   */
  public samplePointOnEdge(edge: VehicleEdge, dist: number): SampledPose {
    const clamped = Math.max(0, Math.min(edge.length, dist));
    const pts = edge.points;
    const cum = edge.cumDist;

    let idx = 0;
    while (idx < cum.length - 2 && cum[idx + 1] < clamped) {
      idx++;
    }

    const segStart = cum[idx];
    const segEnd = cum[idx + 1];
    const segLen = Math.max(0.001, segEnd - segStart);
    const t = Math.max(0, Math.min(1, (clamped - segStart) / segLen));

    const [ax, az] = pts[idx];
    const [bx, bz] = pts[idx + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const inv = 1 / Math.max(0.001, Math.hypot(dx, dz));
    const dirX = dx * inv;
    const dirZ = dz * inv;

    // Right-hand lane normal: dir x up = (dirX,0,dirZ) x (0,1,0) = (-dirZ, 0, dirX)
    const rightX = -dirZ;
    const rightZ = dirX;

    return {
      x: ax + dx * t + rightX * edge.laneOffset,
      z: az + dz * t + rightZ * edge.laneOffset,
      dirX,
      dirZ,
      rotY: Math.atan2(dirX, dirZ),
    };
  }

  public getNextEdges(nodeId: number, prevNodeId: number, preferMajor = false): VehicleEdge[] {
    const node = this.nodes[nodeId];
    if (!node || node.outVehicleEdges.length === 0) return [];
    const all = node.outVehicleEdges.map((id) => this.vehicleEdges[id]);
    const nonReverse = all.filter((e) => e.to !== prevNodeId);
    const pool = nonReverse.length > 0 ? nonReverse : all;
    if (preferMajor) {
      const majors = pool.filter((e) => e.isMajor);
      if (majors.length > 0) return majors;
    }
    return pool;
  }

  public pickSpawnEdgeNear(
    px: number,
    pz: number,
    minDist: number,
    maxDist: number,
    preferMajor = false
  ): VehicleEdge | null {
    const source = preferMajor && this.majorVehicleEdges.length > 0
      ? this.majorVehicleEdges
      : this.vehicleEdges;
    if (source.length === 0) return null;

    const minSq = minDist * minDist;
    const maxSq = maxDist * maxDist;

    for (let attempt = 0; attempt < 28; attempt++) {
      const edge = source[Math.floor(Math.random() * source.length)];
      if (edge.length < 14) continue;
      const mid = edge.points[edge.points.length >> 1];
      const dx = mid[0] - px;
      const dz = mid[1] - pz;
      const dSq = dx * dx + dz * dz;
      if (dSq >= minSq && dSq <= maxSq) {
        return edge;
      }
    }

    // Fallback scan if random sampling missed (e.g., player at map edge)
    let fallback: VehicleEdge | null = null;
    let bestDelta = Infinity;
    const target = (minDist + maxDist) * 0.5;
    for (let i = 0; i < source.length; i += Math.max(1, Math.floor(source.length / 80))) {
      const edge = source[i];
      if (edge.length < 14) continue;
      const mid = edge.points[edge.points.length >> 1];
      const d = Math.hypot(mid[0] - px, mid[1] - pz);
      const delta = Math.abs(d - target);
      if (delta < bestDelta) {
        bestDelta = delta;
        fallback = edge;
      }
    }
    return fallback;
  }

  private findNearestNode(x: number, z: number, minDegree = 1): number {
    let bestId = -1;
    let bestDSq = Infinity;
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      if (n.allNavEdges.length < minDegree) continue;
      const dx = n.x - x;
      const dz = n.z - z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDSq) {
        bestDSq = dSq;
        bestId = i;
      }
    }
    return bestId;
  }

  /**
   * Runs A* shortest path over the real Osasco street graph (drivable + Calçadão).
   * Capped at 2,500 expansions with connected-node retry so GPS distance never spikes.
   */
  public findRoute(startX: number, startZ: number, endX: number, endZ: number): RouteResult {
    const straightDist = Math.hypot(endX - startX, endZ - startZ);
    if (straightDist < 16) {
      return {
        points: [[startX, startZ], [endX, endZ]],
        distanceMeters: straightDist,
      };
    }

    const first = this.runAStar(
      startX,
      startZ,
      endX,
      endZ,
      this.findNearestNode(startX, startZ, 1),
      this.findNearestNode(endX, endZ, 1),
      straightDist
    );

    if (first.distanceMeters <= Math.max(90, straightDist * 2.5)) {
      return first;
    }

    // Retry from better-connected hub nodes if a dead-end footpath caused a wild detour
    const retry = this.runAStar(
      startX,
      startZ,
      endX,
      endZ,
      this.findNearestNode(startX, startZ, 2),
      this.findNearestNode(endX, endZ, 2),
      straightDist
    );

    if (retry.distanceMeters <= Math.max(120, straightDist * 2.6)) {
      return retry;
    }

    return {
      points: [[startX, startZ], [endX, endZ]],
      distanceMeters: straightDist,
    };
  }

  private runAStar(
    startX: number,
    startZ: number,
    endX: number,
    endZ: number,
    startId: number,
    goalId: number,
    straightDist: number
  ): RouteResult {
    if (startId === -1 || goalId === -1 || startId === goalId) {
      return {
        points: [[startX, startZ], [endX, endZ]],
        distanceMeters: straightDist,
      };
    }

    const nCount = this.nodes.length;
    const gScore = new Float32Array(nCount);
    gScore.fill(Infinity);
    const cameEdge = new Int32Array(nCount);
    cameEdge.fill(-1);
    const closed = new Uint8Array(nCount);

    const goalNode = this.nodes[goalId];
    gScore[startId] = 0;

    const heap = new MinHeap();
    heap.push(startId, Math.hypot(goalNode.x - this.nodes[startId].x, goalNode.z - this.nodes[startId].z) * 0.85);

    let expansions = 0;
    let reached = false;
    let bestPartialId = startId;
    let bestPartialH = Infinity;

    while (heap.size > 0 && expansions < 2500) {
      const top = heap.pop()!;
      const cur = top.node;
      if (closed[cur]) continue;
      closed[cur] = 1;
      expansions++;

      if (cur === goalId) {
        reached = true;
        break;
      }

      const cn = this.nodes[cur];
      const curH = Math.hypot(goalNode.x - cn.x, goalNode.z - cn.z);
      if (curH < bestPartialH) {
        bestPartialH = curH;
        bestPartialId = cur;
      }

      for (const edgeId of cn.allNavEdges) {
        const edge = this.navEdges[edgeId];
        if (closed[edge.to]) continue;
        const tentative = gScore[cur] + edge.cost;
        if (tentative < gScore[edge.to]) {
          gScore[edge.to] = tentative;
          cameEdge[edge.to] = edgeId;
          const nextNode = this.nodes[edge.to];
          const h = Math.hypot(goalNode.x - nextNode.x, goalNode.z - nextNode.z) * 0.85;
          heap.push(edge.to, tentative + h);
        }
      }
    }

    const endTrace = reached ? goalId : bestPartialId;
    const edgeStack: NavEdge[] = [];
    let cursor = endTrace;
    let guard = 0;
    while (cursor !== startId && cameEdge[cursor] !== -1 && guard < 1000) {
      const e = this.navEdges[cameEdge[cursor]];
      edgeStack.push(e);
      cursor = e.from;
      guard++;
    }
    edgeStack.reverse();

    const points: [number, number][] = [[startX, startZ]];
    let distMeters = 0;
    let prevX = startX;
    let prevZ = startZ;

    for (const e of edgeStack) {
      for (const p of e.points) {
        const step = Math.hypot(p[0] - prevX, p[1] - prevZ);
        if (step > 1.5) {
          points.push([p[0], p[1]]);
          distMeters += step;
          prevX = p[0];
          prevZ = p[1];
        }
      }
    }

    const tail = Math.hypot(endX - prevX, endZ - prevZ);
    if (tail > 1.0) {
      points.push([endX, endZ]);
      distMeters += tail;
    }

    if (points.length < 2) {
      return {
        points: [[startX, startZ], [endX, endZ]],
        distanceMeters: straightDist,
      };
    }

    return { points, distanceMeters: distMeters };
  }
}
