import type { Point3 } from "../../types/results";

export type SceneView = {
  preset: "orbit" | "front" | "side" | "back" | "top";
  yaw: number;
  pitch: number;
  zoom: number;
  panX: number;
  panY: number;
  targetY?: number;
};
export const DEFAULT_VIEW: SceneView = {
  preset: "orbit",
  yaw: -0.3,
  pitch: 0.2,
  zoom: 1,
  panX: 0,
  panY: 0,
};
export const GRID_STEP_MM = 250;
export const GRID_Y_MM = 1200;
export const CAMERA_ORIGIN: Point3 = [0, 0, 0];
export const SCENE_TARGET: Point3 = [0, 200, 2000];
const VIEW_WIDTH_MM = 3000,
  VIEW_HEIGHT_MM = 2500;

export function presetView(preset: SceneView["preset"]): SceneView {
  if (preset === "orbit") return { ...DEFAULT_VIEW };
  return {
    ...DEFAULT_VIEW,
    preset,
    yaw: preset === "side" ? Math.PI / 2 : preset === "back" ? Math.PI : 0,
    pitch: preset === "top" ? Math.PI / 2 : 0,
  };
}
/** Fixed camera-space projection: loaded files and poses cannot change its reference or scale. */
export function project(
  p: Point3,
  camera: SceneView,
  width: number,
  height: number,
): [number, number] {
  const [x, y] = projectWithDepth(p, camera, width, height);
  return [x, y];
}

/** The first two components are CSS pixels. Depth increases away from the viewer in mm. */
export function projectWithDepth(
  p: Point3,
  camera: SceneView,
  width: number,
  height: number,
): Point3 {
  const x = p[0] - SCENE_TARGET[0],
    y = p[1] - (camera.targetY ?? SCENE_TARGET[1]),
    z = p[2] - SCENE_TARGET[2];
  const rx = x * Math.cos(camera.yaw) + z * Math.sin(camera.yaw),
    rz = -x * Math.sin(camera.yaw) + z * Math.cos(camera.yaw);
  const ry = y * Math.cos(camera.pitch) - rz * Math.sin(camera.pitch),
    scale =
      Math.min(width / VIEW_WIDTH_MM, height / VIEW_HEIGHT_MM) * camera.zoom;
  return [
    width / 2 + rx * scale + camera.panX,
    height / 2 + ry * scale + camera.panY,
    y * Math.sin(camera.pitch) + rz * Math.cos(camera.pitch),
  ];
}
