import { expect, test } from "@playwright/test";
import { parseSkelObj } from "../src/lib/results/skel-obj";
import { createCpuMeshRenderer } from "../src/lib/visualization/skel-mesh-cpu";
import { presetView, project } from "../src/lib/visualization/coordinates";
import {
  normalAlignedFrame,
  pointInCloudFrame,
} from "../src/lib/visualization/point-cloud";
import {
  fitViewPreset,
  meshProjection,
  pickJoint,
} from "../src/lib/visualization/skeleton-fit";
import type { Point3 } from "../src/types/results";

const parse = (obj: string) =>
  parseSkelObj(new TextEncoder().encode(obj).buffer);
const vertices = "v 113.5 -127 1.93e3\r\nv 0 1 2\r\nv 3 4 5\r\n";

test("PDSE OBJ keeps camera millimetres and converts one-based triangles", () => {
  const mesh = parse("# PDSE depth_camera mm\n\n" + vertices + " f  2 1 3\n");
  expect(mesh.positions).toEqual(
    new Float32Array([113.5, -127, 1930, 0, 1, 2, 3, 4, 5]),
  );
  expect(mesh.indices).toEqual(new Uint32Array([1, 0, 2]));
});

test("skeleton meshes can address vertices past the 16-bit limit", () => {
  const mesh = parse("v 0 1 2\n".repeat(65537) + "f 1 65536 65537");
  expect(mesh.indices).toEqual(new Uint32Array([0, 65535, 65536]));
});

test("rejects empty, malformed and out-of-range OBJ records", () => {
  for (const obj of [
    "",
    vertices,
    "f 1 2 3",
    ...["0", "-1", "4", "1.5", "1/2"].map(
      (index) => vertices + "f 1 2 " + index,
    ),
    ...["NaN", "Infinity", "1e40", "0xff"].map(
      (value) => vertices + "v 0 0 " + value + "\nf 1 2 3",
    ),
    vertices + "f 1 2 3 1",
    vertices + "v 1 2\nf 1 2 3",
    vertices + "vn 0 1 2\nf 1 2 3",
  ])
    expect(() => parse(obj)).toThrow();
});

test("CPU depth testing hides rear edges only within the same layer", () => {
  const width = 64,
    height = 64;
  const data = new Uint8ClampedArray(width * height * 4);
  const renderer = createCpuMeshRenderer({
    width,
    height,
    getContext: () => ({
      createImageData: () => ({ width, height, data }),
      putImageData: () => {},
    }),
  } as unknown as HTMLCanvasElement);
  const projection = new Float32Array([
    1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1,
  ]);
  const vertices = `v -0.9 -0.9 -0.5
v 0.9 -0.9 -0.5
v 0 0.9 -0.5
v -0.2 -0.2 0.5
v 0.2 -0.2 0.5
v 0 0.2 0.5
`;
  const front = "f 1 2 3\n",
    rear = "f 6 5 4\n";
  const draw = (triangles: string) => {
    renderer.setMesh("skeleton", parse(vertices + triangles));
    renderer.draw(projection);
    return data.slice();
  };
  const outline = draw(front);
  expect(outline.some(Boolean)).toBe(true);
  expect(draw(front + rear)).toEqual(outline);
  expect(draw(rear + front)).toEqual(outline);
  renderer.setMesh("skin", parse(vertices + front));
  const combined = draw(rear);
  expect(combined).toContain(99);
  expect(combined).toContain(173);
  renderer.remove("skeleton");
  renderer.draw(projection);
  expect(data).not.toContain(173);
  renderer.dispose();
});

test("Mesh vertices and Canvas joints share all views, pan, zoom and floor alignment", () => {
  const width = 815,
    height = 623;
  const point: Point3 = [110, -320, 2100];
  for (const frame of [null, normalAlignedFrame([0.1, -0.88, -0.4])]) {
    for (const preset of ["front", "side", "back", "orbit", "top"] as const) {
      const view = { ...presetView(preset), zoom: 1.7, panX: 13, panY: -7 };
      const m = meshProjection(view, frame, width, height, height - 120);
      const clip = (i: number) =>
        point[0] * m[i] + point[1] * m[i + 4] + point[2] * m[i + 8] + m[i + 12];
      const [x, y] = project(
        pointInCloudFrame(point, frame),
        view,
        width,
        height - 120,
      );
      expect(((clip(0) + 1) * width) / 2).toBeCloseTo(x, 3);
      expect(((1 - clip(1)) * height) / 2).toBeCloseTo(y, 3);
    }
  }
});

test("anatomical views turn with the body without levelling shoulder tilt", () => {
  const positions: Point3[] = [
    [-140, -50, 1900],
    [140, -30, 2100],
    [-70, 250, 1950],
    [70, 250, 2050],
  ];
  const body = {
    joint_names: ["humerus_l", "humerus_r", "femur_l", "femur_r"],
    joint_positions_mm: positions,
  };
  const shoulders = (preset: "front" | "side" | "back") =>
    positions
      .slice(0, 2)
      .map((p) => project(p, fitViewPreset(preset, body, null), 900, 600));
  const [left, right] = shoulders("front");
  expect(left[0]).toBeGreaterThan(right[0]);
  expect(left[1]).toBeLessThan(right[1]);
  const [backLeft, backRight] = shoulders("back");
  expect(backLeft[0]).toBeLessThan(backRight[0]);
  const [sideLeft, sideRight] = shoulders("side");
  expect(sideLeft[0]).toBeCloseTo(sideRight[0]);
});

test("picking cycles coincident observations and fitted joints", () => {
  const observed = { layer: "observation", name: "HIP_LEFT" } as const;
  const fitted = { layer: "skel", name: "femur_l" } as const;
  const points = [observed, fitted].map((joint) => ({
    ...joint,
    x: 100,
    y: 200,
  }));
  expect(pickJoint(points, 100, 200)).toEqual(observed);
  expect(pickJoint(points, 100, 200, observed)).toEqual(fitted);
  expect(pickJoint(points, 100, 200, fitted)).toEqual(observed);
  expect(pickJoint(points, 150, 200)).toBeNull();
});
