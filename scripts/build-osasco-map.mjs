#!/usr/bin/env node
/**
 * GTA Osasco — Real OpenStreetMap Extractor & Closed-Block Processor
 *
 * Fetches real street network, buildings, railways, parks, plazas and shop names
 * from Overpass API for the iconic core of Osasco (SP), projects them into a
 * local metric coordinate system (+x East, +z South, -z North), generates
 * deterministic closed-block Brazilian commercial infill flush to sidewalks,
 * and saves a compact JSON to public/data/osasco-map.json.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const CACHE_DIR = path.join(__dirname, '.cache');
const CACHE_FILE = path.join(CACHE_DIR, 'osasco-raw.json');
const OUT_DIR = path.join(ROOT_DIR, 'public', 'data');
const OUT_FILE = path.join(OUT_DIR, 'osasco-map.json');

const REFRESH = process.argv.includes('--refresh');

const BBOX = {
  minLat: -23.5435,
  maxLat: -23.5255,
  minLon: -46.7855,
  maxLon: -46.7625,
};

const ORIGIN = {
  lat: -23.5335,
  lon: -46.7755,
};

const METERS_PER_DEG_LAT = 110754.0;
const METERS_PER_DEG_LON = 111320.0 * Math.cos((ORIGIN.lat * Math.PI) / 180);

function project(lat, lon) {
  return {
    x: (lon - ORIGIN.lon) * METERS_PER_DEG_LON,
    z: -(lat - ORIGIN.lat) * METERS_PER_DEG_LAT,
  };
}

function r1(n) {
  return Math.round(n * 10) / 10;
}

function r3(n) {
  return Math.round(n * 1000) / 1000;
}

// Deterministic seeded PRNG (Mulberry32)
function createRng(seed) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = createRng(20260711);

function pick(arr) {
  return arr[Math.floor(rng() * arr.length)];
}

async function fetchOverpass() {
  if (!REFRESH && fs.existsSync(CACHE_FILE)) {
    console.log('[map:build] Using cached Overpass data:', CACHE_FILE);
    return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
  }

  const bb = `${BBOX.minLat},${BBOX.minLon},${BBOX.maxLat},${BBOX.maxLon}`;
  const query = `
[out:json][timeout:60];
(
  way["highway"](${bb});
  way["building"](${bb});
  way["railway"~"rail|platform"](${bb});
  way["leisure"~"park|garden|pitch"](${bb});
  way["landuse"~"grass|recreation_ground|village_green"](${bb});
  way["place"="square"](${bb});
  node["name"]["shop"](${bb});
  node["name"]["amenity"](${bb});
  node["railway"="station"](${bb});
);
(._;>;);
out body;
`.trim();

  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ];

  let lastErr = null;
  for (const url of endpoints) {
    try {
      console.log(`[map:build] Querying Overpass API: ${url} ...`);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 75000);
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          'User-Agent': 'GTA-Osasco-MapBuilder/1.0',
        },
        body: new URLSearchParams({ data: query }).toString(),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      const data = await res.json();
      if (!data.elements || data.elements.length < 100) {
        throw new Error(`Unexpected element count: ${data.elements?.length ?? 0}`);
      }
      fs.mkdirSync(CACHE_DIR, { recursive: true });
      fs.writeFileSync(CACHE_FILE, JSON.stringify(data));
      console.log(`[map:build] Cached ${data.elements.length} OSM elements.`);
      return data;
    } catch (err) {
      lastErr = err;
      console.warn(`[map:build] Endpoint failed (${url}):`, err.message);
    }
  }
  throw new Error(`All Overpass endpoints failed: ${lastErr?.message ?? 'unknown'}`);
}

// Geometry helpers
function distSq(ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  return dx * dx + dz * dz;
}

function pointToSegDistSq(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) return distSq(px, pz, ax, az);
  let t = ((px - ax) * vx + (pz - az) * vz) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = ax + vx * t;
  const cz = az + vz * t;
  return distSq(px, pz, cx, cz);
}

function douglasPeucker(pts, tolerance, protectedIndices) {
  if (pts.length <= 2) return pts;
  const tolSq = tolerance * tolerance;
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  if (protectedIndices) {
    for (const idx of protectedIndices) keep[idx] = 1;
  }

  function recurse(start, end) {
    let maxD = 0;
    let maxI = -1;
    const a = pts[start];
    const b = pts[end];
    for (let i = start + 1; i < end; i++) {
      if (keep[i]) {
        recurse(start, i);
        recurse(i, end);
        return;
      }
      const d = pointToSegDistSq(pts[i].x, pts[i].z, a.x, a.z, b.x, b.z);
      if (d > maxD) {
        maxD = d;
        maxI = i;
      }
    }
    if (maxD > tolSq && maxI !== -1) {
      keep[maxI] = 1;
      recurse(start, maxI);
      recurse(maxI, end);
    }
  }

  recurse(0, pts.length - 1);
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    if (keep[i]) out.push(pts[i]);
  }
  return out;
}

function polygonArea(pts) {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    area += pts[i].x * pts[j].z - pts[j].x * pts[i].z;
  }
  return Math.abs(area) * 0.5;
}

function polygonCentroid(pts) {
  let cx = 0;
  let cz = 0;
  for (const p of pts) {
    cx += p.x;
    cz += p.z;
  }
  return { x: cx / pts.length, z: cz / pts.length };
}

function pointInPolygon(px, pz, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const zi = poly[i].z;
    const xj = poly[j].x;
    const zj = poly[j].z;
    const intersect = zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function segmentsIntersect(ax, az, bx, bz, cx, cz, dx, dz) {
  function orient(px, pz, qx, qz, rx, rz) {
    return (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  }
  const o1 = orient(ax, az, bx, bz, cx, cz);
  const o2 = orient(ax, az, bx, bz, dx, dz);
  const o3 = orient(cx, cz, dx, dz, ax, az);
  const o4 = orient(cx, cz, dx, dz, bx, bz);
  return o1 * o2 < 0 && o3 * o4 < 0;
}

function getObbCorners(cx, cz, w, d, angle) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const hw = w * 0.5;
  const hd = d * 0.5;
  return [
    { x: cx - hw * cos + hd * sin, z: cz - hw * sin - hd * cos },
    { x: cx + hw * cos + hd * sin, z: cz + hw * sin - hd * cos },
    { x: cx + hw * cos - hd * sin, z: cz + hw * sin + hd * cos },
    { x: cx - hw * cos - hd * sin, z: cz - hw * sin + hd * cos },
  ];
}

function satOverlap(polyA, polyB, margin = 0) {
  const polys = [polyA, polyB];
  for (const poly of polys) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const nx = -(b.z - a.z);
      const nz = b.x - a.x;
      const len = Math.hypot(nx, nz);
      if (len < 1e-6) continue;
      const ux = nx / len;
      const uz = nz / len;

      let minA = Infinity, maxA = -Infinity;
      for (const p of polyA) {
        const proj = p.x * ux + p.z * uz;
        if (proj < minA) minA = proj;
        if (proj > maxA) maxA = proj;
      }
      let minB = Infinity, maxB = -Infinity;
      for (const p of polyB) {
        const proj = p.x * ux + p.z * uz;
        if (proj < minB) minB = proj;
        if (proj > maxB) maxB = proj;
      }
      if (maxA + margin <= minB || maxB + margin <= minA) {
        return false;
      }
    }
  }
  return true;
}

function obbClearOfSegment(cx, cz, w, d, angle, ax, az, bx, bz, clearance) {
  const corners = getObbCorners(cx, cz, w, d, angle);
  // Check segment endpoints inside expanded OBB
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  const hw = w * 0.5 + clearance;
  const hd = d * 0.5 + clearance;
  for (const [px, pz] of [[ax, az], [bx, bz]]) {
    const dx = px - cx;
    const dz = pz - cz;
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (Math.abs(lx) < hw && Math.abs(lz) < hd) return false;
  }
  // Check corners distance to segment
  const cSq = clearance * clearance;
  for (const p of corners) {
    if (pointToSegDistSq(p.x, p.z, ax, az, bx, bz) < cSq) return false;
  }
  // Check segment crossing OBB edges
  for (let i = 0; i < 4; i++) {
    const p1 = corners[i];
    const p2 = corners[(i + 1) % 4];
    if (segmentsIntersect(ax, az, bx, bz, p1.x, p1.z, p2.x, p2.z)) return false;
  }
  // Check midpoints of OBB edges against segment (prevents narrow roads slipping inside wide building)
  for (let i = 0; i < 4; i++) {
    const p1 = corners[i];
    const p2 = corners[(i + 1) % 4];
    const mx = (p1.x + p2.x) * 0.5;
    const mz = (p1.z + p2.z) * 0.5;
    if (pointToSegDistSq(mx, mz, ax, az, bx, bz) < cSq) return false;
  }
  // Check center distance to segment
  if (pointToSegDistSq(cx, cz, ax, az, bx, bz) < cSq) return false;
  return true;
}

class SpatialGrid {
  constructor(cellSize = 24) {
    this.cellSize = cellSize;
    this.cells = new Map();
  }
  _key(ix, iz) {
    return `${ix},${iz}`;
  }
  insertBox(minX, minZ, maxX, maxZ, item) {
    const x0 = Math.floor(minX / this.cellSize);
    const x1 = Math.floor(maxX / this.cellSize);
    const z0 = Math.floor(minZ / this.cellSize);
    const z1 = Math.floor(maxZ / this.cellSize);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const k = this._key(ix, iz);
        let bucket = this.cells.get(k);
        if (!bucket) {
          bucket = [];
          this.cells.set(k, bucket);
        }
        bucket.push(item);
      }
    }
  }
  queryBox(minX, minZ, maxX, maxZ) {
    const x0 = Math.floor(minX / this.cellSize);
    const x1 = Math.floor(maxX / this.cellSize);
    const z0 = Math.floor(minZ / this.cellSize);
    const z1 = Math.floor(maxZ / this.cellSize);
    const seen = new Set();
    const out = [];
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const bucket = this.cells.get(this._key(ix, iz));
        if (!bucket) continue;
        for (const item of bucket) {
          if (!seen.has(item)) {
            seen.add(item);
            out.push(item);
          }
        }
      }
    }
    return out;
  }
}

function classifyRoad(tags) {
  const hw = tags.highway || '';
  const name = (tags.name || '').trim();
  const isOneway = tags.oneway === 'yes' || tags.oneway === '1' || tags.oneway === 'true';

  if (hw === 'steps' || hw === 'indoor' || hw === 'proposed' || hw === 'construction' || hw === 'track' || hw === 'bridleway' || hw === 'cycleway') {
    return null;
  }

  const isNamedPlaza = /largo de osasco|ant[oô]nio\s+ag[uú]/i.test(name);
  if (hw === 'footway' || hw === 'path') {
    if (!isNamedPlaza) return null;
    return { type: 'pedestrian', width: 8.5, isPedestrian: true, isOneway: false, priority: 1 };
  }

  switch (hw) {
    case 'motorway':
    case 'trunk':
    case 'primary':
      return { type: hw, width: isOneway ? 9.5 : 14.0, isPedestrian: false, isOneway, priority: 3 };
    case 'motorway_link':
    case 'trunk_link':
    case 'primary_link':
    case 'secondary_link':
    case 'tertiary_link':
      return { type: hw, width: 7.0, isPedestrian: false, isOneway, priority: 4 };
    case 'secondary':
      return { type: hw, width: isOneway ? 8.0 : 10.5, isPedestrian: false, isOneway, priority: 2 };
    case 'tertiary':
      return { type: hw, width: isOneway ? 7.0 : 9.0, isPedestrian: false, isOneway, priority: 2 };
    case 'residential':
    case 'unclassified':
    case 'living_street':
      return { type: hw, width: 7.2, isPedestrian: false, isOneway, priority: 5 };
    case 'service':
      return { type: hw, width: 4.8, isPedestrian: false, isOneway, priority: 6 };
    case 'pedestrian':
      return { type: 'pedestrian', width: isNamedPlaza ? 10.5 : 8.5, isPedestrian: true, isOneway: false, priority: 1 };
    default:
      return null;
  }
}

const DEFAULT_SHOP_SIGNS = [
  'SUA LOJA AQUI',
  'SUA LOJA AQUI',
  'DOGÃO DO CALÇADÃO',
  'PADARIA ANTÔNIO AGÚ',
  'FARMÁCIA CENTRAL',
  'ÓTICA OSASCO',
  'AÇAÍ DA ESTAÇÃO',
  'MERCADO DO CENTRO',
  'LOJÃO POPULAR',
  'GALERIA OSASCO',
  'CAFÉ DO LARGO',
  'BARBEARIA CENTRO',
  'CHAVEIRO 24H',
  'MODA AUTONOMISTAS',
];

const COMMERCIAL_PALETTES = [
  '#f0eadf',
  '#e7e1d5',
  '#ebe3d3',
  '#e0e4e8',
  '#ede2dc',
  '#dce3e5',
  '#e9e6df',
  '#f3ece2',
];

const RESIDENTIAL_PALETTES = [
  '#efe9de',
  '#e8ddd1',
  '#dde3df',
  '#e6e2da',
  '#eadcd6',
  '#dce1e6',
];

const TOWER_PALETTES = [
  '#dce2e8',
  '#d7dce0',
  '#e2ded6',
  '#cfd7df',
  '#d9dcd7',
];

const AWNING_COLORS = [
  '#c0392b',
  '#1f6f8b',
  '#2c6e49',
  '#d35400',
  '#2e4a7d',
  '#8c3b4a',
  '#c28b2e',
];

function computeBuildingStyle(tags, cx, cz, calcadaoCenter, autonomistasZ) {
  const bType = (tags.building || '').toLowerCase();
  const amenity = (tags.amenity || '').toLowerCase();
  const shop = (tags.shop || '').toLowerCase();
  const name = (tags.name || '').toLowerCase();

  let explicitHeight = 0;
  if (tags.height) {
    const parsed = parseFloat(String(tags.height).replace(',', '.'));
    if (!Number.isNaN(parsed) && parsed > 2 && parsed < 180) explicitHeight = parsed;
  }
  const levels = tags['building:levels'] ? parseInt(tags['building:levels'], 10) : 0;
  if (!explicitHeight && levels > 0 && levels < 50) {
    explicitHeight = levels * 3.3 + 1.0;
  }

  const distCalc = Math.hypot(cx - calcadaoCenter.x, cz - calcadaoCenter.z);
  const distAuto = Math.abs(cz - autonomistasZ);

  if (/shopping uni/i.test(name) || bType === 'mall' || bType === 'retail' && distCalc > 550) {
    return { style: 'mall', height: explicitHeight || 17.5, color: '#e8e2d8' };
  }
  if (amenity === 'townhall' || /prefeitura/i.test(name) || bType === 'civic' || bType === 'public') {
    return { style: 'civic', height: explicitHeight || 18.0, color: '#eae6de' };
  }
  if (bType === 'church' || bType === 'cathedral' || /catedral/i.test(name)) {
    return { style: 'civic', height: explicitHeight || 22.0, color: '#efeae1' };
  }
  if (bType === 'apartments' || bType === 'office' || (explicitHeight >= 18)) {
    return {
      style: 'tower',
      height: explicitHeight || (19 + rng() * 18),
      color: pick(TOWER_PALETTES),
    };
  }
  if (bType === 'commercial' || shop || distCalc < 420 || distAuto < 120) {
    return {
      style: 'commercial',
      height: explicitHeight || (7.5 + rng() * 7.5),
      color: pick(COMMERCIAL_PALETTES),
    };
  }
  return {
    style: 'residential',
    height: explicitHeight || (6.8 + rng() * 8.2),
    color: pick(RESIDENTIAL_PALETTES),
  };
}

async function main() {
  const raw = await fetchOverpass();
  const nodes = new Map();
  const ways = [];

  for (const el of raw.elements) {
    if (el.type === 'node') {
      const p = project(el.lat, el.lon);
      nodes.set(el.id, { id: el.id, lat: el.lat, lon: el.lon, x: p.x, z: p.z, tags: el.tags || {} });
    } else if (el.type === 'way') {
      ways.push(el);
    }
  }

  // Harvest real OSM shop / amenity names for Brazilian storefronts
  const realShopNames = new Set();
  for (const el of raw.elements) {
    const nm = el.tags?.name?.trim();
    if (!nm || nm.length < 3 || nm.length > 26) continue;
    if (el.tags?.shop || ['cafe', 'restaurant', 'fast_food', 'bakery', 'pharmacy', 'bank'].includes(el.tags?.amenity)) {
      realShopNames.add(nm.toUpperCase());
    }
  }
  const shopSignPool = [
    ...DEFAULT_SHOP_SIGNS,
    ...Array.from(realShopNames).slice(0, 40),
  ];

  // Collect raw roads first to find node sharing counts (intersections)
  const rawRoadWays = [];
  const nodeUsage = new Map();
  for (const w of ways) {
    if (!w.tags?.highway || !Array.isArray(w.nodes) || w.nodes.length < 2) continue;
    const cls = classifyRoad(w.tags);
    if (!cls) continue;
    const validNodes = w.nodes.filter((id) => nodes.has(id));
    if (validNodes.length < 2) continue;
    rawRoadWays.push({ way: w, cls, nodeIds: validNodes });
    for (const id of validNodes) {
      nodeUsage.set(id, (nodeUsage.get(id) || 0) + 1);
    }
  }

  // Build simplified roads preserving shared intersection nodes
  const roads = [];
  const intersectionMap = new Map();
  const roadGrid = new SpatialGrid(24);
  const antonioAguPoints = [];
  const largoPoints = [];
  const autonomistasPoints = [];

  for (const { way, cls, nodeIds } of rawRoadWays) {
    const pts = nodeIds.map((id) => {
      const n = nodes.get(id);
      return { x: n.x, z: n.z, id };
    });
    const protectedIdx = new Set();
    for (let i = 0; i < nodeIds.length; i++) {
      if ((nodeUsage.get(nodeIds[i]) || 0) >= 2) protectedIdx.add(i);
    }
    const simplified = douglasPeucker(pts, 0.8, protectedIdx);
    if (simplified.length < 2) continue;

    const name = (way.tags.name || '').trim();
    const roadObj = {
      id: way.id,
      name: name || (cls.isPedestrian ? 'Via de Pedestres' : 'Rua Local'),
      type: cls.type,
      width: r1(cls.width),
      oneway: cls.isOneway,
      isPedestrian: cls.isPedestrian,
      priority: cls.priority,
      points: simplified.map((p) => [r1(p.x), r1(p.z)]),
    };
    roads.push(roadObj);

    if (/ant[oô]nio\s+ag[uú]/i.test(name) && cls.isPedestrian) {
      for (const p of simplified) antonioAguPoints.push(p);
    }
    if (/largo de osasco/i.test(name)) {
      for (const p of simplified) largoPoints.push(p);
    }
    if (/autonomistas/i.test(name) && cls.type === 'primary') {
      for (const p of simplified) {
        if (Math.abs(p.x) < 250) autonomistasPoints.push(p);
      }
    }

    // Track intersections
    for (const p of simplified) {
      if ((nodeUsage.get(p.id) || 0) >= 2) {
        let entry = intersectionMap.get(p.id);
        if (!entry) {
          entry = { x: p.x, z: p.z, maxWidth: cls.width, count: 0, streets: new Set(), hasDrivable: false };
          intersectionMap.set(p.id, entry);
        }
        entry.maxWidth = Math.max(entry.maxWidth, cls.width);
        entry.count++;
        if (name) entry.streets.add(name);
        if (!cls.isPedestrian) entry.hasDrivable = true;
      }
    }

    // Insert road segments into spatial grid
    const pad = cls.width * 0.5 + 3.0;
    for (let i = 0; i < simplified.length - 1; i++) {
      const a = simplified[i];
      const b = simplified[i + 1];
      const seg = {
        ax: a.x,
        az: a.z,
        bx: b.x,
        bz: b.z,
        halfWidth: cls.width * 0.5,
        isPedestrian: cls.isPedestrian,
        name: roadObj.name,
        roadId: roadObj.id,
      };
      roadGrid.insertBox(
        Math.min(a.x, b.x) - pad,
        Math.min(a.z, b.z) - pad,
        Math.max(a.x, b.x) + pad,
        Math.max(a.z, b.z) + pad,
        seg
      );
    }
  }

  const intersections = [];
  for (const entry of intersectionMap.values()) {
    if (entry.count < 2) continue;
    intersections.push({
      x: r1(entry.x),
      z: r1(entry.z),
      radius: r1(Math.max(3.6, entry.maxWidth * 0.56)),
      hasCrosswalk: entry.hasDrivable && entry.maxWidth >= 7.0,
      streets: Array.from(entry.streets).slice(0, 4),
    });
  }

  // Railways
  const railways = [];
  const railGrid = new SpatialGrid(24);
  for (const w of ways) {
    const rw = w.tags?.railway;
    if (rw !== 'rail' && rw !== 'platform') continue;
    const pts = (w.nodes || []).map((id) => nodes.get(id)).filter(Boolean);
    if (pts.length < 2) continue;
    const simplified = douglasPeucker(pts, 1.5);
    railways.push({
      id: w.id,
      type: rw,
      points: simplified.map((p) => [r1(p.x), r1(p.z)]),
    });
    const pad = rw === 'rail' ? 11.0 : 5.5;
    for (let i = 0; i < simplified.length - 1; i++) {
      const a = simplified[i];
      const b = simplified[i + 1];
      railGrid.insertBox(
        Math.min(a.x, b.x) - pad,
        Math.min(a.z, b.z) - pad,
        Math.max(a.x, b.x) + pad,
        Math.max(a.z, b.z) + pad,
        { ax: a.x, az: a.z, bx: b.x, bz: b.z, pad }
      );
    }
  }

  // Parks & plazas
  const parks = [];
  const parkGrid = new SpatialGrid(24);
  for (const w of ways) {
    const t = w.tags || {};
    const isPark =
      ['park', 'garden', 'pitch'].includes(t.leisure) ||
      ['grass', 'recreation_ground', 'village_green'].includes(t.landuse) ||
      t.place === 'square';
    if (!isPark || !Array.isArray(w.nodes) || w.nodes.length < 4) continue;
    if (w.nodes[0] !== w.nodes[w.nodes.length - 1]) continue;
    const rawPts = w.nodes.slice(0, -1).map((id) => nodes.get(id)).filter(Boolean);
    if (rawPts.length < 3) continue;
    const simplified = douglasPeucker(rawPts, 1.2);
    if (simplified.length < 3) continue;
    const area = polygonArea(simplified);
    if (area < 60 || area > 120000) continue;

    const polyObj = {
      id: w.id,
      name: t.name || '',
      kind: t.place === 'square' ? 'plaza' : 'park',
      points: simplified.map((p) => [r1(p.x), r1(p.z)]),
    };
    parks.push(polyObj);

    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of simplified) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    parkGrid.insertBox(minX, minZ, maxX, maxZ, { pts: simplified });
  }

  // Landmark reference coordinates (matched from real OSM data with verified fallbacks)
  function findOsmCenter(predicate, fallbackLat, fallbackLon) {
    let best = null;
    for (const el of raw.elements) {
      if (!predicate(el)) continue;
      if (el.type === 'node') {
        const p = project(el.lat, el.lon);
        best = { x: p.x, z: p.z };
        break;
      }
      if (el.type === 'way' && Array.isArray(el.nodes) && el.nodes.length > 0) {
        const pts = el.nodes.map((id) => nodes.get(id)).filter(Boolean);
        if (pts.length > 0) {
          best = polygonCentroid(pts);
          break;
        }
      }
    }
    return best || project(fallbackLat, fallbackLon);
  }

  const estacaoPos = findOsmCenter(
    (el) => el.tags?.railway === 'station' && /osasco/i.test(el.tags?.name || ''),
    -23.5277015,
    -46.7759232
  );
  const shoppingPos = findOsmCenter(
    (el) => /shopping uni[aã]o de osasco/i.test(el.tags?.name || '') && !/subesta/i.test(el.tags?.name || ''),
    -23.5389956,
    -46.7655307
  );
  const prefeituraPos = findOsmCenter(
    (el) => el.tags?.amenity === 'townhall' && /prefeitura.*osasco/i.test(el.tags?.name || ''),
    -23.5408615,
    -46.7733302
  );
  const catedralPos = findOsmCenter(
    (el) => /catedral.*santo ant/i.test(el.tags?.name || '') && !/estacionamento/i.test(el.tags?.name || ''),
    -23.53872,
    -46.78295
  );
  const largoPos =
    largoPoints.length > 0 ? polygonCentroid(largoPoints) : project(-23.5284, -46.7761);
  const calcadaoPos =
    antonioAguPoints.length > 0 ? polygonCentroid(antonioAguPoints) : project(-23.5305, -46.7764);
  const autonomistasPos =
    autonomistasPoints.length > 0 ? polygonCentroid(autonomistasPoints) : project(-23.5378, -46.7755);

  const landmarks = [
    {
      id: 'largo_osasco',
      name: 'Largo de Osasco',
      shortName: 'Largo de Osasco',
      description: 'Coração comercial e ponto de encontro na saída da estação',
      x: r1(largoPos.x),
      z: r1(largoPos.z),
      color: '#f59e0b',
    },
    {
      id: 'estacao_osasco',
      name: 'Estação Osasco (CPTM)',
      shortName: 'Estação CPTM',
      description: 'Integração das linhas 8-Diamante e 9-Esmeralda',
      x: r1(estacaoPos.x),
      z: r1(estacaoPos.z),
      color: '#0284c7',
    },
    {
      id: 'calcadao',
      name: 'Calçadão (Rua Antônio Agú)',
      shortName: 'Calçadão',
      description: 'O calçadão comercial mais movimentado de Osasco',
      x: r1(calcadaoPos.x),
      z: r1(calcadaoPos.z),
      color: '#ea580c',
    },
    {
      id: 'autonomistas',
      name: 'Av. dos Autonomistas',
      shortName: 'Autonomistas',
      description: 'Principal avenida de Osasco, cercada de comércio e torres',
      x: r1(autonomistasPos.x),
      z: r1(autonomistasPos.z),
      color: '#2563eb',
    },
    {
      id: 'catedral',
      name: 'Catedral de Santo Antônio',
      shortName: 'Catedral',
      description: 'Marco religioso e arquitetônico tradicional da cidade',
      x: r1(catedralPos.x),
      z: r1(catedralPos.z),
      color: '#7c3aed',
    },
    {
      id: 'prefeitura',
      name: 'Prefeitura de Osasco',
      shortName: 'Prefeitura',
      description: 'Paço municipal no eixo cívico da Avenida Lázaro de Mello Brandão',
      x: r1(prefeituraPos.x),
      z: r1(prefeituraPos.z),
      color: '#0f766e',
    },
    {
      id: 'shopping_uniao',
      name: 'Shopping União de Osasco',
      shortName: 'Shopping União',
      description: 'Um dos maiores polos de compras e lazer da Grande SP',
      x: r1(shoppingPos.x),
      z: r1(shoppingPos.z),
      color: '#db2777',
    },
  ];

  // Building ingestion + spatial grid for closed-block infill
  const buildingGrid = new SpatialGrid(24);
  const osmBuildings = [];
  const infillBuildings = [];
  let nextBuildingId = 1;

  for (const w of ways) {
    if (!w.tags?.building || !Array.isArray(w.nodes) || w.nodes.length < 4) continue;
    if (w.nodes[0] !== w.nodes[w.nodes.length - 1]) continue;
    const rawPts = w.nodes.slice(0, -1).map((id) => nodes.get(id)).filter(Boolean);
    if (rawPts.length < 3) continue;
    const simplified = douglasPeucker(rawPts, 0.7);
    if (simplified.length < 3) continue;
    const area = polygonArea(simplified);
    if (area < 20 || area > 65000) continue;

    const c = polygonCentroid(simplified);
    const st = computeBuildingStyle(w.tags, c.x, c.z, calcadaoPos, autonomistasPos.z);

    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of simplified) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }

    const polyData = {
      id: nextBuildingId++,
      kind: 'poly',
      style: st.style,
      color: st.color,
      height: r1(st.height),
      points: simplified.map((p) => [r1(p.x), r1(p.z)]),
      name: w.tags.name || undefined,
    };
    osmBuildings.push(polyData);
    buildingGrid.insertBox(minX, minZ, maxX, maxZ, {
      corners: simplified,
      minX,
      minZ,
      maxX,
      maxZ,
    });
  }

  // Deterministic Closed-Block Street-Frontage Infill
  const sortedRoads = [...roads].sort((a, b) => a.priority - b.priority);
  const MAX_TOTAL_BUILDINGS = 1850;
  const SIDEWALK_CLEARANCE = 2.6;

  // Compute world bounds from projection
  const bMin = project(BBOX.maxLat, BBOX.minLon);
  const bMax = project(BBOX.minLat, BBOX.maxLon);

  const landmarkKeepClear = [
    { x: largoPos.x, z: largoPos.z, r: 24 },
    { x: estacaoPos.x, z: estacaoPos.z, r: 30 },
    { x: catedralPos.x, z: catedralPos.z, r: 28 },
  ];

  function canPlaceObb(cx, cz, w, d, angle, ownRoadId) {
    // Keep inside bbox with slight margin
    if (cx < bMin.x + 15 || cx > bMax.x - 15 || cz < bMin.z + 15 || cz > bMax.z - 15) return false;

    for (const kp of landmarkKeepClear) {
      if (Math.hypot(cx - kp.x, cz - kp.z) < kp.r + Math.max(w, d) * 0.4) return false;
    }

    const rad = Math.hypot(w * 0.5, d * 0.5) + 1.0;
    const minX = cx - rad;
    const maxX = cx + rad;
    const minZ = cz - rad;
    const maxZ = cz + rad;

    // 1. Check roads (strict clearance so buildings sit flush behind sidewalks, never on asphalt)
    const nearRoads = roadGrid.queryBox(minX, minZ, maxX, maxZ);
    for (const seg of nearRoads) {
      const clearance = seg.halfWidth + (seg.roadId === ownRoadId ? SIDEWALK_CLEARANCE - 0.15 : SIDEWALK_CLEARANCE - 0.35);
      if (!obbClearOfSegment(cx, cz, w, d, angle, seg.ax, seg.az, seg.bx, seg.bz, clearance)) {
        return false;
      }
    }

    // 2. Check railways
    const nearRails = railGrid.queryBox(minX, minZ, maxX, maxZ);
    for (const seg of nearRails) {
      if (!obbClearOfSegment(cx, cz, w, d, angle, seg.ax, seg.az, seg.bx, seg.bz, seg.pad)) {
        return false;
      }
    }

    // 3. Check parks/plazas
    const nearParks = parkGrid.queryBox(minX, minZ, maxX, maxZ);
    const corners = getObbCorners(cx, cz, w, d, angle);
    for (const pk of nearParks) {
      if (pointInPolygon(cx, cz, pk.pts)) return false;
      for (const c of corners) {
        if (pointInPolygon(c.x, c.z, pk.pts)) return false;
      }
    }

    // 4. Check existing buildings (allow tight edge-to-edge packing with -0.08 tolerance)
    const nearBldgs = buildingGrid.queryBox(minX, minZ, maxX, maxZ);
    for (const b of nearBldgs) {
      if (b.maxX < minX || b.minX > maxX || b.maxZ < minZ || b.minZ > maxZ) continue;
      if (satOverlap(corners, b.corners, -0.12)) {
        return false;
      }
    }
    return true;
  }

  for (const road of sortedRoads) {
    if (osmBuildings.length + infillBuildings.length >= MAX_TOTAL_BUILDINGS) break;
    if (road.type === 'service' || road.type.endsWith('_link')) continue;

    const halfW = road.width * 0.5;
    const pts = road.points;
    for (let i = 0; i < pts.length - 1; i++) {
      if (osmBuildings.length + infillBuildings.length >= MAX_TOTAL_BUILDINGS) break;
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const segLen = Math.hypot(dx, dz);
      if (segLen < 12) continue;

      const dirX = dx / segLen;
      const dirZ = dz / segLen;
      const angle = Math.atan2(dz, dx);
      // Perpendicular unit normal
      const normX = -dirZ;
      const normZ = dirX;

      for (const side of [-1, 1]) {
        let cursor = 4.0;
        while (cursor + 9.0 < segLen - 3.5) {
          if (osmBuildings.length + infillBuildings.length >= MAX_TOTAL_BUILDINGS) break;
          const distToEnd = segLen - 3.5 - cursor;
          const lotW = Math.min(distToEnd, road.isPedestrian ? 8.5 + rng() * 4.5 : 9.0 + rng() * 5.5);
          const distCalc = Math.hypot((ax + dirX * cursor) - calcadaoPos.x, (az + dirZ * cursor) - calcadaoPos.z);
          const isCentral = distCalc < 420 || road.isPedestrian || road.type === 'primary';

          const lotD = isCentral ? 11.5 + rng() * 5.0 : 10.0 + rng() * 4.5;
          const cx = ax + dirX * (cursor + lotW * 0.5) + normX * side * (halfW + SIDEWALK_CLEARANCE + lotD * 0.5);
          const cz = az + dirZ * (cursor + lotW * 0.5) + normZ * side * (halfW + SIDEWALK_CLEARANCE + lotD * 0.5);

          if (canPlaceObb(cx, cz, lotW, lotD, angle, road.id)) {
            const distAuto = Math.abs(cz - autonomistasPos.z);
            let style = 'commercial';
            let height = 8.0 + rng() * 6.5;
            let color = pick(COMMERCIAL_PALETTES);

            if (road.isPedestrian || distCalc < 360) {
              style = 'commercial';
              height = 7.8 + rng() * 7.8; // 2-4 floors sobrados
              color = pick(COMMERCIAL_PALETTES);
            } else if ((road.type === 'primary' || distAuto < 110) && rng() < 0.42) {
              style = 'tower';
              height = 20.0 + rng() * 20.0; // clean mid/high-rise
              color = pick(TOWER_PALETTES);
            } else if (road.type === 'residential' && distCalc > 450 && rng() < 0.72) {
              style = 'residential';
              height = 6.5 + rng() * 7.5;
              color = pick(RESIDENTIAL_PALETTES);
            }

            const hasAwning = style === 'commercial' && (road.isPedestrian || distCalc < 500 || rng() < 0.65);
            const hasSign = style === 'commercial' && (road.isPedestrian || distCalc < 520 || rng() < 0.55);

            const bObj = {
              id: nextBuildingId++,
              kind: 'obb',
              x: r1(cx),
              z: r1(cz),
              w: r1(lotW),
              d: r1(lotD),
              angle: r3(angle),
              height: r1(height),
              style,
              color,
              frontSide: -side, // side facing the road (-side normal points toward road)
              awningColor: hasAwning ? pick(AWNING_COLORS) : undefined,
              signText: hasSign ? pick(shopSignPool) : undefined,
            };
            infillBuildings.push(bObj);

            const corners = getObbCorners(cx, cz, lotW, lotD, angle);
            let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
            for (const c of corners) {
              if (c.x < minX) minX = c.x;
              if (c.x > maxX) maxX = c.x;
              if (c.z < minZ) minZ = c.z;
              if (c.z > maxZ) maxZ = c.z;
            }
            buildingGrid.insertBox(minX, minZ, maxX, maxZ, { corners, minX, minZ, maxX, maxZ });

            // Tight wall-to-wall Brazilian block packing (0.15m seam)
            cursor += lotW + 0.15;
          } else {
            cursor += 4.5;
          }
        }
      }
    }
  }

  // Player spawn at Largo de Osasco facing South down Calçadão (Rua Antônio Agú)
  const spawnPoint = {
    x: r1(largoPos.x),
    z: r1(largoPos.z),
    rotY: r3(0), // +Z (South toward Calçadão archway and Rua Antônio Agú)
  };

  // Snap vehicle spawns to exact drivable street segments
  function findNearestDrivableSpawn(targetX, targetZ, minDistFromTarget = 0, usedCoords = []) {
    let best = null;
    let bestScore = Infinity;
    for (const r of roads) {
      if (r.isPedestrian || r.type === 'service' || r.width < 6.5) continue;
      for (let i = 0; i < r.points.length - 1; i++) {
        const [ax, az] = r.points[i];
        const [bx, bz] = r.points[i + 1];
        const segLen = Math.hypot(bx - ax, bz - az);
        if (segLen < 12) continue;
        const mx = (ax + bx) * 0.5;
        const mz = (az + bz) * 0.5;
        const d = Math.hypot(mx - targetX, mz - targetZ);
        if (d < minDistFromTarget) continue;
        let tooClose = false;
        for (const u of usedCoords) {
          if (Math.hypot(mx - u.x, mz - u.z) < 28) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;
        const score = d + (r.type === 'primary' ? -15 : 0);
        if (score < bestScore) {
          bestScore = score;
          const dx = bx - ax;
          const dz = bz - az;
          // Offset slightly to right lane
          const len = Math.hypot(dx, dz);
          const nx = -dz / len;
          const nz = dx / len;
          const laneOffset = r.oneway ? 0 : Math.min(2.1, r.width * 0.22);
          best = {
            x: r1(mx + nx * laneOffset),
            z: r1(mz + nz * laneOffset),
            rotY: r3(Math.atan2(dx, dz)),
            roadName: r.name,
          };
        }
      }
    }
    return best;
  }

  const carTemplates = [
    { kind: 'hatch', color: '#dc2626', target: { x: largoPos.x + 28, z: largoPos.z + 18 } },
    { kind: 'taxi', color: '#facc15', target: { x: largoPos.x - 35, z: largoPos.z + 32 } },
    { kind: 'sedan', color: '#2563eb', target: { x: calcadaoPos.x + 65, z: calcadaoPos.z } },
    { kind: 'pickup', color: '#f8fafc', target: { x: autonomistasPos.x, z: autonomistasPos.z } },
    { kind: 'hatch', color: '#0d9488', target: { x: autonomistasPos.x + 160, z: autonomistasPos.z } },
    { kind: 'sedan', color: '#475569', target: { x: catedralPos.x + 40, z: catedralPos.z - 25 } },
    { kind: 'pickup', color: '#ea580c', target: { x: prefeituraPos.x, z: prefeituraPos.z - 55 } },
    { kind: 'hatch', color: '#4f46e5', target: { x: shoppingPos.x - 60, z: shoppingPos.z - 40 } },
  ];

  const vehicleSpawns = [];
  for (const tpl of carTemplates) {
    const sp = findNearestDrivableSpawn(tpl.target.x, tpl.target.z, 0, vehicleSpawns);
    if (sp) {
      vehicleSpawns.push({
        x: sp.x,
        z: sp.z,
        rotY: sp.rotY,
        kind: tpl.kind,
        color: tpl.color,
        roadName: sp.roadName,
      });
    }
  }

  const neighborhoods = [
    {
      name: 'Centro',
      x: r1((largoPos.x + calcadaoPos.x) * 0.5),
      z: r1((largoPos.z + calcadaoPos.z) * 0.5),
      radius: 650,
    },
    { name: 'Vila Yara', x: r1(shoppingPos.x + 220), z: r1(shoppingPos.z - 60), radius: 520 },
    { name: 'Bela Vista', x: r1(catedralPos.x - 160), z: r1(catedralPos.z + 180), radius: 520 },
    { name: 'Presidente Altino', x: r1(estacaoPos.x + 760), z: r1(estacaoPos.z - 80), radius: 520 },
    { name: 'Km 18', x: r1(estacaoPos.x - 760), z: r1(estacaoPos.z + 60), radius: 520 },
  ];

  const mapData = {
    meta: {
      city: 'Osasco',
      state: 'SP',
      source: 'OpenStreetMap (Overpass API)',
      origin: ORIGIN,
      bbox: BBOX,
      bounds: {
        minX: r1(bMin.x),
        maxX: r1(bMax.x),
        minZ: r1(bMin.z),
        maxZ: r1(bMax.z),
      },
      generatedAt: new Date().toISOString(),
    },
    spawnPoint,
    vehicleSpawns,
    landmarks,
    neighborhoods,
    roads,
    intersections,
    railways,
    parks,
    buildings: [...osmBuildings, ...infillBuildings],
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const json = JSON.stringify(mapData);
  fs.writeFileSync(OUT_FILE, json);

  const kb = (Buffer.byteLength(json, 'utf8') / 1024).toFixed(1);
  console.log('\n[map:build] ✅ GTA Osasco map generated successfully!');
  console.log(`  Output:         ${OUT_FILE}`);
  console.log(`  Size:           ${kb} KB`);
  console.log(`  Roads:          ${roads.length}`);
  console.log(`  Intersections:  ${intersections.length}`);
  console.log(`  OSM Buildings:  ${osmBuildings.length}`);
  console.log(`  Infill Blocks:  ${infillBuildings.length}`);
  console.log(`  Total Bldgs:    ${mapData.buildings.length}`);
  console.log(`  Parks/Plazas:   ${parks.length}`);
  console.log(`  Railways:       ${railways.length}`);
  console.log(`  Landmarks:      ${landmarks.map((l) => l.shortName).join(', ')}`);
  console.log(`  Vehicle Spawns: ${vehicleSpawns.length}`);
  console.log(`  Spawn Point:    (${spawnPoint.x}, ${spawnPoint.z})`);
}

main().catch((err) => {
  console.error('[map:build] Fatal error:', err);
  process.exit(1);
});
