import type { Point3 } from "../../types/results";
import type { JointSelection, SkeletonFit } from "../../types/skeleton";
import { presetView, projectWithDepth, type SceneView } from "./coordinates";
import { pointInCloudFrame, type CloudFrame } from "./point-cloud";

/** Set the camera heading only. The fitted shoulder and hip tilts stay visible. */
export function fitViewPreset(
  preset: SceneView["preset"],
  skeleton: Pick<SkeletonFit["skeleton"], "joint_names" | "joint_positions_mm">,
  frame: CloudFrame | null,
): SceneView {
  const view = presetView(preset);
  if (preset === "orbit" || preset === "top") return view;
  const point = (name: string) =>
    skeleton.joint_positions_mm[skeleton.joint_names.indexOf(name)];
  let x = 0,
    z = 0;
  for (const bone of ["humerus", "femur"]) {
    const left = point(bone + "_l"),
      right = point(bone + "_r");
    if (!left || !right) continue;
    const a = pointInCloudFrame(left, frame),
      b = pointInCloudFrame(right, frame);
    x += a[0] - b[0];
    z += a[2] - b[2];
  }
  if (Math.hypot(x, z) > 1e-6) view.yaw += Math.atan2(z, x);
  return view;
}

/** Sample the same affine projection used by the 2D overlay at the four basis points. */
export function meshProjection(
  view: SceneView,
  frame: CloudFrame | null,
  width: number,
  height: number,
  projectionHeight = height,
): Float32Array {
  const clip = (p: Point3): Point3 => {
    const [x, y, depth] = projectWithDepth(
      pointInCloudFrame(p, frame),
      view,
      width,
      projectionHeight,
    );
    // WebGL clip space has Y up. Keep a fixed ±32 m depth range around the scene target.
    return [(2 * x) / width - 1, 1 - (2 * y) / height, depth / 32000];
  };
  const origin = clip([0, 0, 0]);
  const axis = (point: Point3) => clip(point).map((v, i) => v - origin[i]);
  return new Float32Array([
    ...axis([1, 0, 0]),
    0,
    ...axis([0, 1, 0]),
    0,
    ...axis([0, 0, 1]),
    0,
    ...origin,
    1,
  ]);
}

export type ProjectedJoint = JointSelection & { x: number; y: number };

/** A repeated click cycles through overlapping markers, including side views. */
export function pickJoint(
  points: ProjectedJoint[],
  x: number,
  y: number,
  current?: JointSelection,
): JointSelection | null {
  const distance = (point: ProjectedJoint) =>
    Math.hypot(x - point.x, y - point.y);
  const hits = points
    .filter((p) => distance(p) <= 14)
    .sort((a, b) => distance(a) - distance(b));
  if (!hits.length) return null;
  const previous = hits.findIndex(
    (p) => p.layer === current?.layer && p.name === current.name,
  );
  const { layer, name } = hits[(previous + 1) % hits.length];
  return { layer, name };
}
