export interface Vec2 {
  x: number;
  z: number;
}

export interface RoadData {
  id: number;
  name: string;
  type: string;
  width: number;
  oneway: boolean;
  isPedestrian: boolean;
  priority: number;
  points: [number, number][];
}

export interface IntersectionData {
  x: number;
  z: number;
  radius: number;
  hasCrosswalk: boolean;
  streets: string[];
}

export interface RailwayData {
  id: number;
  type: 'rail' | 'platform';
  points: [number, number][];
}

export interface ParkData {
  id: number;
  name: string;
  kind: 'park' | 'plaza';
  points: [number, number][];
}

export type BuildingStyle = 'commercial' | 'residential' | 'tower' | 'civic' | 'mall';

export interface PolyBuildingData {
  id: number;
  kind: 'poly';
  style: BuildingStyle;
  color: string;
  height: number;
  points: [number, number][];
  name?: string;
}

export interface ObbBuildingData {
  id: number;
  kind: 'obb';
  x: number;
  z: number;
  w: number;
  d: number;
  angle: number;
  height: number;
  style: BuildingStyle;
  color: string;
  frontSide: number;
  awningColor?: string;
  signText?: string;
}

export type BuildingData = PolyBuildingData | ObbBuildingData;

export interface LandmarkData {
  id: string;
  name: string;
  shortName: string;
  description: string;
  x: number;
  z: number;
  color: string;
}

export interface VehicleSpawn {
  x: number;
  z: number;
  rotY: number;
  kind: 'hatch' | 'sedan' | 'pickup' | 'taxi';
  color: string;
  roadName?: string;
}

export interface NeighborhoodData {
  name: string;
  x: number;
  z: number;
  radius: number;
}

export interface OsascoMapData {
  meta: {
    city: string;
    state: string;
    source: string;
    origin: { lat: number; lon: number };
    bbox: { minLat: number; maxLat: number; minLon: number; maxLon: number };
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
    generatedAt: string;
  };
  spawnPoint: { x: number; z: number; rotY: number };
  vehicleSpawns: VehicleSpawn[];
  landmarks: LandmarkData[];
  neighborhoods: NeighborhoodData[];
  roads: RoadData[];
  intersections: IntersectionData[];
  railways: RailwayData[];
  parks: ParkData[];
  buildings: BuildingData[];
}
