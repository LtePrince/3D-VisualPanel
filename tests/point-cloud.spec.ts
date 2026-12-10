import { expect, test } from "@playwright/test";
import type { Point3 } from "../src/types/results";
import type { FloorPlane } from "../src/types/calibration";
import { presetView, project } from "../src/lib/visualization/coordinates";
import {
  fitPointCloudView,
  floorDisplayReference,
  normalAlignedFrame,
  planeGrid,
  pointInCloudFrame,
  projectPointCloud,
} from "../src/lib/visualization/point-cloud";
import { floorReference } from "./fixtures/floor-reference";

const normal: Point3 = [0.010655143, -0.914254817, -0.404999503];
const plane: FloorPlane = {
  n: normal,
  p: [80, 700, -(1500 + normal[0] * 80 + normal[1] * 700) / normal[2]],
  d: 1500,
  p_unit: "mm",
  d_unit: "mm",
};
const close = (actual: Point3, expected: Point3) =>
  actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i], 10));

test("skeleton and cloud share the normal rotation and the floor patch uses both p and d", () => {
  const plane = floorReference.result.plane;
  const before = JSON.stringify(plane);
  const floor = floorDisplayReference(plane)!;
  close(floor.center, [100, 1500, 500]);
  close(pointInCloudFrame([100, 100, 700], floor.frame), [100, 500, 500]);
  close(pointInCloudFrame([0, 0, 0], floor.frame), [0, 0, 0]);
  const grid = planeGrid(plane);
  for (const x of [-1500, 0, 1500])
    for (const z of [-1500, 0, 1500])
      expect(pointInCloudFrame(grid(x, z), floor.frame)[1]).toBeCloseTo(
        floor.heightMm,
        10,
      );
  expect(JSON.stringify(plane)).toBe(before);
});

test("before calibration the point cloud retains camera coordinates", () => {
  const point: Point3 = [210, 1400, 2300];
  expect(normalAlignedFrame(null)).toBeNull();
  expect(pointInCloudFrame(point, null)).toEqual(point);
  expect(projectPointCloud(point, null, presetView("orbit"), 900, 600)).toEqual(
    project(point, presetView("orbit"), 900, 600),
  );
});

test("positive display Y opposes n and points down with gravity", () => {
  const frame = normalAlignedFrame(normal)!;
  close(pointInCloudFrame(normal, frame), [0, -Math.hypot(...normal), 0]);
  close(pointInCloudFrame(normal.map((value) => -value) as Point3, frame), [
    0,
    Math.hypot(...normal),
    0,
  ]);
  const view = presetView("front");
  const origin = projectPointCloud([0, 0, 0], frame, view, 900, 600);
  const up = projectPointCloud(
    frame.y.map((v) => -v * 750) as Point3,
    frame,
    view,
    900,
    600,
  );
  const down = projectPointCloud(
    frame.y.map((v) => v * 750) as Point3,
    frame,
    view,
    900,
    600,
  );
  expect(up[0]).toBeCloseTo(origin[0], 10);
  expect(up[1]).toBeLessThan(origin[1]);
  expect(down[1]).toBeGreaterThan(origin[1]);
});

test("normal alignment remains a proper rotation for tilted and vertical camera poses", () => {
  const normals: Point3[] = [
    normal,
    [0, -1, 0],
    [0, 1, 0],
    [0, 0, -1],
    [0, 0, 1],
    [1, 0, 0],
    [-1, 0, 0],
  ];
  const point: Point3 = [-320, 1540, 4100];
  for (const n of normals) {
    const frame = normalAlignedFrame(n)!;
    close(pointInCloudFrame(frame.x, frame), [1, 0, 0]);
    close(pointInCloudFrame(frame.y, frame), [0, 1, 0]);
    close(pointInCloudFrame(frame.z, frame), [0, 0, 1]);
    const { x, y, z } = frame;
    const determinant =
      x[0] * (y[1] * z[2] - y[2] * z[1]) -
      x[1] * (y[0] * z[2] - y[2] * z[0]) +
      x[2] * (y[0] * z[1] - y[1] * z[0]);
    expect(determinant).toBeCloseTo(1, 10);
    expect(Math.hypot(...pointInCloudFrame(point, frame))).toBeCloseTo(
      Math.hypot(...point),
      8,
    );
    close(pointInCloudFrame([0, 0, 0], frame), [0, 0, 0]);
  }
});

test("the saved floor is horizontal below the camera without changing exported coefficients", () => {
  const before = JSON.stringify(plane),
    frame = normalAlignedFrame(plane.n)!;
  const grid = planeGrid(plane);
  for (const x of [-1500, 0, 1500])
    for (const z of [-1500, 0, 1500]) {
      const point = grid(x, z);
      expect(pointInCloudFrame(point, frame)[1]).toBeCloseTo(
        plane.d / Math.hypot(...normal),
        8,
      );
    }
  expect(JSON.stringify(plane)).toBe(before);
});

test("reset and presets fit the aligned point cloud and floor grid on desktop and mobile", () => {
  const frame = normalAlignedFrame(normal)!;
  const grid = planeGrid(plane);
  const points: Point3[] = [
    [0, 0, 0],
    [-2800, -2000, 5800],
    [2900, 2400, 5500],
  ];
  for (const x of [-1500, 1500])
    for (const z of [-1500, 1500]) points.push(grid(x, z));
  for (const preset of ["orbit", "front", "side", "top"] as const)
    for (const [width, height] of [
      [900, 650],
      [350, 390],
    ]) {
      const view = fitPointCloudView(
        points,
        plane,
        presetView(preset),
        width,
        height,
        frame,
      );
      for (const point of points) {
        const [x, y] = projectPointCloud(point, frame, view, width, height);
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(width);
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThan(height);
      }
    }
});

test("invalid normals do not create an aligned frame", () => {
  expect(normalAlignedFrame([0, 0, 0])).toBeNull();
  expect(normalAlignedFrame([NaN, -1, 0])).toBeNull();
});
