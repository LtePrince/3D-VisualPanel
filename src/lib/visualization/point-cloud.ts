import type { Point3 } from "@/types/results";
import type { FloorPlane } from "@/types/calibration";
import { DEFAULT_VIEW, project, type SceneView } from "./coordinates";

export const DEFAULT_CLOUD_VIEW: SceneView = { ...DEFAULT_VIEW, zoom: 0.6 };

export type CloudFrame = { x: Point3; y: Point3; z: Point3 };
export const CAMERA_CLOUD_FRAME: CloudFrame = {
  x: [1, 0, 0],
  y: [0, 1, 0],
  z: [0, 0, 1],
};
const dot = (a: Point3, b: Point3) =>
  a.reduce((sum, value, i) => sum + value * b[i], 0);
const cross = (a: Point3, b: Point3): Point3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (v: Point3) =>
  v.map((value) => value / Math.hypot(...v)) as Point3;

/** Right-handed display basis: +Y opposes the up normal, +Z points forward. */
export function normalAlignedFrame(normal: Point3 | null): CloudFrame | null {
  if (!normal || !normal.every(Number.isFinite) || Math.hypot(...normal) < 1e-9)
    return null;
  const y = unit(normal).map((value) => -value) as Point3;
  // Preserve the camera's horizontal heading; IMU alone supplies no compass heading.
  const forward: Point3 = [0, 0, 1];
  let z = forward.map((value, i) => value - dot(forward, y) * y[i]) as Point3;
  if (Math.hypot(...z) < 1e-6) {
    // Looking straight down/up leaves the camera X axis as a stable reference.
    const right: Point3 = [1, 0, 0];
    const x = unit(
      right.map((value, i) => value - dot(right, y) * y[i]) as Point3,
    );
    return { x, y, z: cross(x, y) };
  }
  z = unit(z);
  return { x: cross(y, z), y, z };
}

export function pointInCloudFrame(
  point: Point3,
  frame: CloudFrame | null,
): Point3 {
  return frame
    ? [dot(point, frame.x), dot(point, frame.y), dot(point, frame.z)]
    : point;
}

export type FloorDisplay = {
  frame: CloudFrame;
  center: Point3;
  heightMm: number;
};

/** Same camera-origin frame as the calibrated cloud; p anchors the floor patch. */
export function floorDisplayReference(plane: FloorPlane): FloorDisplay | null {
  const frame = normalAlignedFrame(plane.n);
  if (!frame) return null;
  const heightMm = plane.d / Math.hypot(...plane.n);
  const center = pointInCloudFrame(plane.p, frame);
  center[1] = heightMm;
  return { frame, center, heightMm };
}

export function projectPointCloud(
  point: Point3,
  frame: CloudFrame | null,
  view: SceneView,
  width: number,
  height: number,
): [number, number] {
  return project(pointInCloudFrame(point, frame), view, width, height);
}

// Display tangents for a backend plane; no floor is estimated in the browser.
export function planeGrid(plane: FloorPlane) {
  const n = plane.n;
  let u: Point3 = [n[1], -n[0], 0];
  if (Math.hypot(...u) < 0.1) u = [0, n[2], -n[1]];
  const length = Math.hypot(...u);
  u = u.map((value) => value / length) as Point3;
  const v: Point3 = [
    n[1] * u[2] - n[2] * u[1],
    n[2] * u[0] - n[0] * u[2],
    n[0] * u[1] - n[1] * u[0],
  ];
  return (x: number, z: number) =>
    plane.p.map((value, i) => value + x * u[i] + z * v[i]) as Point3;
}

/** Fit the complete display scene by zoom only, retaining the camera origin. */
export function fitPointCloudView(
  points: Point3[],
  plane: FloorPlane | null,
  view: SceneView,
  width: number,
  height: number,
  frame: CloudFrame | null = null,
): SceneView {
  const base = { ...view, zoom: 1, panX: 0, panY: 0 };
  if (width <= 0 || height <= 0)
    return { ...base, zoom: DEFAULT_CLOUD_VIEW.zoom };
  const axes = frame ?? CAMERA_CLOUD_FRAME;
  const bounds: Point3[] = [
    ...points,
    [0, 0, 0],
    axes.x.map((value) => value * 300) as Point3,
    axes.y.map((value) => value * 750) as Point3,
    axes.y.map((value) => value * -750) as Point3,
    axes.z.map((value) => value * 750) as Point3,
  ];
  if (plane) {
    const at = planeGrid(plane);
    for (const x of [-1500, 1500])
      for (const z of [-1500, 1500]) bounds.push(at(x, z));
  }
  let extentX = 1,
    extentY = 1;
  for (const point of bounds) {
    const [x, y] = projectPointCloud(point, frame, base, width, height);
    extentX = Math.max(extentX, Math.abs(x - width / 2));
    extentY = Math.max(extentY, Math.abs(y - height / 2));
  }
  const zoom = Math.min(
    DEFAULT_CLOUD_VIEW.zoom,
    (width / 2 - Math.min(60, width * 0.2)) / extentX,
    (height / 2 - Math.min(40, height * 0.2)) / extentY,
  );
  return { ...base, zoom: Math.max(0.01, zoom) };
}
