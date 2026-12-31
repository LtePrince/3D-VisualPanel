import type { Page } from "@playwright/test";
import type { Job } from "../../src/types/resources";
import type { RigCalibrationRequest } from "../../src/types/rig";

export const directory = "/workspace/3D-PDSE/outputs";
export const id = "5".repeat(32);
export const calibrationId = "3".repeat(32);
export const primary = { index: 0, serial_number: "PRIMARY-10" };
export const secondary = { index: 1, serial_number: "SECONDARY-20" };
export const defaults = {
  master_index: primary.index,
  subordinate_index: secondary.index,
  master_serial: primary.serial_number,
  subordinate_serial: secondary.serial_number,
  offset_us: 160,
  tolerance_us: 1000,
  exposure_us: 8000,
  color: "1080p",
  depth: "NFOV_UNBINNED",
  fps: 15,
};

export const rigIdentity = {
  serial_a: primary.serial_number,
  serial_b: secondary.serial_number,
  calibration_a: "a".repeat(64),
  calibration_b: "b".repeat(64),
};

export function savedCalibration(
  { capture_id, square_mm }: RigCalibrationRequest,
  count: number,
  level?: unknown,
) {
  return {
    ...rigIdentity,
    capture_id,
    square_mm,
    level,
    schema_version: "pdse.rig-calibration.v1",
    id: calibrationId,
    created: 140,
    transform: "depth_b_to_depth_a",
    position_unit: "mm",
    translation_mm: [611.5, 0, 0],
    rotation: [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
    baseline_mm: 611.5,
    rms_px: 0.37,
    used_indices: Array.from({ length: count - 1 }, (_, i) => i + 1),
    rejected: [{ index: count, reason: "Insufficient shared corners" }],
  };
}

/** Generate real JPEGs and expose server-pushed job events on both camera pages. */
export async function setupRigFeed(page: Page) {
  const [rgb_a, rgb_b] = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 160;
    canvas.height = 90;
    const context = canvas.getContext("2d")!;
    return ["#124340", "#443511"].map((color) => {
      context.fillStyle = color;
      context.fillRect(0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/jpeg").split(",")[1];
    });
  });
  await page.addInitScript(() => {
    class Stream extends EventTarget {
      static OPEN = 1;
      readyState = 1;
      forward = (event: Event) =>
        this.dispatchEvent(
          new MessageEvent("job-update", {
            data: (event as CustomEvent).detail,
          }),
        );
      constructor() {
        super();
        window.addEventListener("rig-job", this.forward);
      }
      close() {
        window.removeEventListener("rig-job", this.forward);
      }
    }
    window.EventSource = Stream as unknown as typeof EventSource;
  });
  const publish = (update: Job) =>
    page.evaluate(
      (detail) => window.dispatchEvent(new CustomEvent("rig-job", { detail })),
      JSON.stringify(update),
    );
  return { rgb_a, rgb_b, publish };
}
