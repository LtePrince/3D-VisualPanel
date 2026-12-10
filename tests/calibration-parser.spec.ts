import { expect, test } from "@playwright/test";
import {
  parseCalibrationSnapshot,
  parseFloorReference,
  parseFloorReferences,
} from "../src/lib/api/calibration";
import { floorReference } from "./fixtures/floor-reference";

const idle = {
  session_id: "session",
  revision: 1,
  updated: 100,
  status: "stale",
  imu: null,
  cloud: null,
  calibration: { id: null, status: "idle", elapsed_seconds: 0, result: null },
  saved: null,
};

test("saved references are sorted by calibration creation time, preserving n, p and d", () => {
  const older = {
    ...floorReference,
    id: "older",
    result: { ...floorReference.result, created: 100 },
  };
  const data = { items: [older, floorReference] };
  expect(parseFloorReferences(data)).toEqual([floorReference, older]);
  expect(data.items[0]).toBe(older);
});
test("invalid or incompatible saved references are rejected", () => {
  const { result } = floorReference;
  for (const change of [
    { status: "rejected" },
    { coordinate_system: "world" },
    { plane: { ...result.plane, n: [0, 0, 0] } },
    { plane: { ...result.plane, p_unit: "m" } },
    { plane: { ...result.plane, d: 1400 } },
    { plane: { ...result.plane, d: NaN } },
  ])
    expect(() =>
      parseFloorReference({
        ...floorReference,
        result: { ...result, ...change },
      }),
    ).toThrow("floor calibration");
  expect(() => parseFloorReferences({ items: null })).toThrow("list");
});

test("accepts a waiting session without inventing live values", () => {
  const state = parseCalibrationSnapshot(JSON.stringify(idle));
  expect(state.imu).toBeNull();
  expect(state.cloud).toBeNull();
});
test("rejects malformed, oversized, or nonnumeric point clouds", () => {
  for (const points of [[[1, 2]], [[1, "x", 3]], Array(4001).fill([1, 2, 3])])
    expect(() =>
      parseCalibrationSnapshot(JSON.stringify({ ...idle, cloud: { points } })),
    ).toThrow("point cloud");
});
test("rejects invalid IMU vectors and incompatible plane units", () => {
  expect(() =>
    parseCalibrationSnapshot(
      JSON.stringify({ ...idle, imu: { acceleration_m_s2: null } }),
    ),
  ).toThrow("IMU");
  expect(() =>
    parseCalibrationSnapshot(
      JSON.stringify({
        ...idle,
        saved: {
          result: {
            plane: {
              n: [0, -1, 0],
              p: [0, 1.5, 0],
              d: 1.5,
              p_unit: "m",
              d_unit: "m",
            },
          },
        },
      }),
    ),
  ).toThrow("plane");
});
test("preserves backend millimetres and calibration coefficients", () => {
  const plane = {
    n: [0, -1, 0],
    p: [100, 1500, 2200],
    d: 1500,
    p_unit: "mm",
    d_unit: "mm",
  };
  const state = parseCalibrationSnapshot(
    JSON.stringify({ ...idle, saved: { result: { plane } } }),
  );
  expect(state.saved?.result.plane).toEqual(plane);
});
