import type { Point3 } from "@/types/results";
import type { SkeletonClouds } from "@/types/skeleton";

export const cloudColors = { cloudA: "#61b8ff", cloudB: "#f192ca" };

// Use the existing joint canvas above either mesh renderer. The caller supplies
// its exact camera-to-screen transform, including floor alignment and pan.
export function drawSkeletonClouds(
  ctx: CanvasRenderingContext2D,
  clouds: SkeletonClouds,
  cameraPoint: (point: Point3) => [number, number],
) {
  ctx.save();
  ctx.globalAlpha = 0.52;
  function draw(points: Float32Array, color: string) {
    ctx.fillStyle = color;
    for (let i = 0; i < points.length; i += 3) {
      const [x, y] = cameraPoint([points[i], points[i + 1], points[i + 2]]);
      ctx.fillRect(x - 1, y - 1, 2, 2);
    }
  }
  if (clouds.a) draw(clouds.a, cloudColors.cloudA);
  if (clouds.b) draw(clouds.b, cloudColors.cloudB);
  ctx.restore();
}
