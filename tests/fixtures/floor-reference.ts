import type { FloorReference } from "../../src/types/calibration";

export const floorReference: FloorReference = {
  id: "accepted-floor",
  path: "/workspace/3D-PDSE/outputs/calibrations/accepted-floor.json",
  result: {
    schema_version: "pdse.floor-calibration.v1",
    status: "accepted",
    coordinate_system: "depth_camera",
    position_unit: "mm",
    serial_number: "camera-test",
    created: 200,
    plane: {
      n: [0, -0.8, -0.6],
      p: [100, 900, 1300],
      d: 1500,
      p_unit: "mm",
      d_unit: "mm",
    },
  },
};
