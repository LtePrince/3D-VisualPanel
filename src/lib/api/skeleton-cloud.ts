import type { Settings } from "@/types/results";
import type { SkeletonClouds, SkeletonSelection } from "@/types/skeleton";
import { api } from "./client";

type Capture = Pick<
  SkeletonSelection,
  "frame_id" | "body_id" | "timestamp_usec"
>;
type CloudView = Capture & { points_mm: number[] };
type CloudResponse = Capture & {
  keypoints_sha256: string;
  views: { a: CloudView; b?: CloudView };
};

function matchesCapture(view: Capture, source: SkeletonSelection) {
  return (
    view?.frame_id === source.frame_id &&
    view.body_id === source.body_id &&
    view.timestamp_usec === source.timestamp_usec
  );
}

function samples(view: CloudView) {
  const points = view?.points_mm;
  if (
    !Array.isArray(points) ||
    points.length > 18000 * 3 ||
    points.length % 3 !== 0 ||
    !points.every(
      (value) => Number.isFinite(value) && Number.isFinite(Math.fround(value)),
    ) ||
    ![view.frame_id, view.body_id, view.timestamp_usec].every(
      (value) => Number.isSafeInteger(value) && value >= 0,
    )
  )
    throw Error("Invalid point cloud data.");
  return points.length ? new Float32Array(points) : undefined;
}

export async function readSkeletonClouds(
  settings: Settings,
  source: SkeletonSelection,
  signal: AbortSignal,
): Promise<SkeletonClouds> {
  const result = await api<CloudResponse>(
    settings,
    "/skeletons/point-cloud",
    { signal },
    {
      path: source.path,
      keypoints_sha256: source.keypoints_sha256,
      frame_id: String(source.frame_id),
      body_id: String(source.body_id),
    },
  );
  // B has its own capture IDs and clock. Only A identifies the requested frame.
  if (
    result?.keypoints_sha256 !== source.keypoints_sha256 ||
    !matchesCapture(result, source) ||
    !matchesCapture(result.views?.a, source)
  )
    throw Error("Point cloud does not match this frame and body.");
  return {
    a: samples(result.views.a),
    b: result.views.b && samples(result.views.b),
  };
}
