import type { FloorReference } from "./calibration";

export type Point3 = [number, number, number];
export type Body = {
  id: number;
  positions: Point3[];
  confidence: (number | null)[];
  validity: (boolean | null)[];
};
export type Frame = {
  id: number;
  timestampUs: number;
  time: number;
  status: string;
  bodies: Body[];
};
export type Recording = {
  id: string;
  sha256?: string | null;
  name: string;
  kind: "video" | "photo";
  jointNames: string[];
  edges: [number, number][];
  frames: Frame[];
  coordinates: { frame: string; unit: string; scale: string };
  model: string;
  floorCalibration: FloorReference | null;
  raw: unknown;
};
export type Settings = {
  /** Server-owned backend identity for browser-state scoping, not a fetch target. */
  serviceUrl: string;
  resourceDir: string;
  device: "cpu" | "cuda";
  gpuIndex: number;
  timeoutMs: number;
  maxFrames: number;
  showPoints: boolean;
  showBones: boolean;
  showGrid: boolean;
  minConfidence: number;
};
