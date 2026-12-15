import type { Point3 } from "../../types/results";
import {
  CAMERA_ORIGIN,
  GRID_STEP_MM,
  GRID_Y_MM,
  SCENE_TARGET,
} from "./coordinates";

type Pixel = [number, number];

export function sceneCanvas(
  ctx: CanvasRenderingContext2D,
  at: (p: Point3) => Pixel,
) {
  const style = getComputedStyle(ctx.canvas);
  const token = (name: string) => style.getPropertyValue(name).trim();

  function line(a: Pixel, b: Pixel) {
    ctx.beginPath();
    ctx.moveTo(...a);
    ctx.lineTo(...b);
    ctx.stroke();
  }

  function circle(center: Pixel, radius: number, filled = false) {
    ctx.beginPath();
    ctx.arc(...center, radius, 0, 2 * Math.PI);
    if (filled) ctx.fill();
    else ctx.stroke();
  }

  function drawGrid(center: Point3 = [0, GRID_Y_MM, 3000], originWidth = 1) {
    // The calibrated center is already in the display frame.
    const [x, y, z] = center;
    ctx.strokeStyle = token("--grid");
    ctx.lineWidth = 1;
    for (let dx = -1500; dx <= 1500; dx += GRID_STEP_MM)
      line(at([x + dx, y, z - 3000]), at([x + dx, y, z + 3000]));
    for (let dz = -3000; dz <= 3000; dz += GRID_STEP_MM)
      line(at([x - 1500, y, z + dz]), at([x + 1500, y, z + dz]));

    const [ox, oy] = at(CAMERA_ORIGIN);
    ctx.strokeStyle = ctx.fillStyle = token("--secondary");
    ctx.lineWidth = originWidth;
    line([ox - 5, oy], [ox + 5, oy]);
    line([ox, oy - 5], [ox, oy + 5]);
    ctx.font = "10px ui-monospace, monospace";
    ctx.fillText("CAMERA / 0", ox + 9, oy - 7);
  }

  function drawAxes(base: Pixel, lengthMm: number, labelGap: number) {
    const zero = at(SCENE_TARGET);
    const colors = ["--accent", "--warning", "--secondary"];
    for (const [i, color] of colors.entries()) {
      const tip: Point3 = [...SCENE_TARGET];
      tip[i] += lengthMm;
      const [x, y] = at(tip);
      const end: Pixel = [base[0] + x - zero[0], base[1] + y - zero[1]];
      ctx.strokeStyle = ctx.fillStyle = token(color);
      line(base, end);
      ctx.fillText("XYZ"[i], end[0] + labelGap, end[1] - labelGap);
    }
  }

  return { token, line, circle, drawGrid, drawAxes };
}
