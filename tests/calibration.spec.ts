import { expect, test, type Page } from "@playwright/test";

const jobId = "1".repeat(32),
  attemptId = "2".repeat(32);
const result = {
  schema_version: "pdse.floor-calibration.v1",
  status: "accepted",
  serial_number: "fixture-camera",
  created: 100,
  camera_tilt_degrees: 23.899878,
  plane: {
    n: [0.010655143, -0.914254817, -0.404999503],
    p: [87.839981, 676.849247, 2110.92256],
    d: 1472.799323,
    p_unit: "mm",
    d_unit: "mm",
  },
  quality: {
    total_frames: 10,
    accepted_frames: 10,
    rms_mm: 8.671236,
    height_stddev_mm: 0.185,
  },
  rejection_reasons: [],
  frames: [],
};
const live = {
  session_id: jobId,
  revision: 1,
  updated: 100,
  status: "live",
  job_status: "running",
  error: null,
  serial_number: "fixture-camera",
  imu: {
    acceleration_m_s2: [3.031, -0.105, -9.388],
    angular_velocity_rad_s: [0.0171, 0.0078, 0.0065],
    acc_timestamp_usec: 1796627768332493,
    gyro_timestamp_usec: 1796627768332493,
    acceleration_norm_m_s2: 9.8655,
    gravity_direction_depth: [-0.010655143, 0.914254817, 0.404999503],
    camera_tilt_degrees: 23.899878,
  },
  cloud: {
    timestamp_usec: 1796627768027036,
    points: [
      [0, 700, 2100],
      [100, 600, 2300],
      [-200, 800, 1900],
    ],
    source_points: 7900,
    age_seconds: 0,
  },
  calibration: { id: null, status: "idle", elapsed_seconds: 0, result: null },
  saved: null,
};

async function setup(page: Page) {
  await page.addInitScript(() => {
    const streams = new Set<Stream>();
    class Stream extends EventTarget {
      readyState = 0;
      onopen: ((event: Event) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      constructor(public url: string) {
        super();
        streams.add(this);
        queueMicrotask(() => {
          if (this.readyState !== 2) {
            this.readyState = 1;
            this.onopen?.(new Event("open"));
          }
        });
      }
      close() {
        this.readyState = 2;
        streams.delete(this);
      }
    }
    window.EventSource = Stream as unknown as typeof EventSource;
    window.addEventListener("calibration:test", (event) => {
      const payload = (event as CustomEvent).detail;
      streams.forEach((stream) => {
        if (!stream.url.includes("/calibration/events")) return;
        if (payload.error) stream.onerror?.(new Event("error"));
        else
          stream.dispatchEvent(
            new MessageEvent("calibration-update", {
              data: JSON.stringify(payload),
            }),
          );
      });
    });
    Object.defineProperty(window, "calibrationStreams", {
      get: () =>
        [...streams].filter((stream) =>
          stream.url.includes("/calibration/events"),
        ).length,
    });
  });
  const state = {
    jobs: [] as Record<string, unknown>[],
    stopped: 0,
    calibrated: 0,
  };
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname,
      method = route.request().method();
    if (path.endsWith("/jobs/calibration") && method === "POST") {
      const job = {
        id: jobId,
        kind: "calibration",
        status: "running",
        directory: "/workspace/3D-PDSE/outputs",
        filename: "calibration.json",
        source_id: null,
        output_id: null,
        captures_read: 0,
        elapsed_seconds: 0,
        created: 100,
        error: null,
        duration: 600,
      };
      state.jobs = [job];
      return route.fulfill({ status: 202, json: job });
    }
    if (path.endsWith("/stop")) {
      state.stopped++;
      state.jobs[0] = { ...state.jobs[0], status: "cancelled" };
      return route.fulfill({ json: state.jobs[0] });
    }
    if (path.endsWith("/calibrate")) {
      state.calibrated++;
      return route.fulfill({
        status: 202,
        json: { id: attemptId, status: "collecting" },
      });
    }
    if (path.endsWith("/calibration/result"))
      return route.fulfill({
        json: result,
        headers: {
          "Content-Disposition":
            'attachment; filename="floor-calibration.json"',
        },
      });
    if (path.endsWith("/calibration"))
      return route.fulfill({
        json: {
          ...live,
          status: "stopped",
          job_status: "cancelled",
          imu: null,
          cloud: null,
          saved: {
            path: "/workspace/3D-PDSE/outputs/calibrations/accepted.json",
            result,
            orientation_matches: true,
            orientation_change_degrees: 0,
          },
        },
      });
    if (path.endsWith("/jobs")) return route.fulfill({ json: state.jobs });
    if (path.endsWith("/resources"))
      return route.fulfill({
        json: { directory: "/workspace/3D-PDSE/outputs", items: [] },
      });
    return route.fulfill({ status: 404, json: { detail: "Not found" } });
  });
  await page.goto("/calibration");
  return state;
}

async function start(page: Page) {
  await page.getByRole("button", { name: "Start camera", exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { calibrationStreams: number })
            .calibrationStreams,
      ),
    )
    .toBe(1);
  await page.evaluate(
    (data) =>
      window.dispatchEvent(
        new CustomEvent("calibration:test", { detail: data }),
      ),
    live,
  );
  await expect(page.getByTestId("imu-tilt")).toHaveText("23.900");
}

test("calibration precedes recording and shows live values and accepted mm coefficients", async ({
  page,
}, testInfo) => {
  const state = await setup(page);
  const links = page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link");
  await expect(links.nth(0)).toContainText("Calibration");
  await expect(links.nth(1)).toContainText("RGBD recording");
  await expect(page.getByTestId("imu-tilt")).toHaveText("—");
  await start(page);
  await expect(page.getByTestId("imu-acceleration")).toHaveText(
    "[3.031, -0.105, -9.388]",
  );
  await page.getByRole("button", { name: "Calibrate floor (10 s)" }).click();
  await expect.poll(() => state.calibrated).toBe(1);
  await page.evaluate(
    (data) =>
      window.dispatchEvent(
        new CustomEvent("calibration:test", { detail: data }),
      ),
    {
      ...live,
      revision: 3,
      calibration: {
        id: attemptId,
        status: "accepted",
        elapsed_seconds: 10,
        result,
      },
      saved: {
        path: "/workspace/3D-PDSE/outputs/calibrations/accepted.json",
        result,
        orientation_matches: true,
        orientation_change_degrees: 0,
      },
    },
  );
  await expect(page.getByText("1472.799", { exact: true })).toBeVisible();
  await expect(
    page.getByText("[87.840, 676.849, 2110.923]", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Download JSON" })).toBeVisible();
  await expect(page.getByTestId("point-cloud-coordinate-frame")).toContainText(
    "+Y = -n (down)",
  );
  await page.getByLabel("Point cloud view").selectOption("side");
  await page.getByRole("button", { name: "Reset view", exact: true }).click();
  await expect(page.getByLabel("Point cloud view")).toHaveValue("orbit");
  await expect(page.getByTestId("point-cloud-coordinate-frame")).toContainText(
    "+Y = -n (down)",
  );
  await page.screenshot({
    path: testInfo.outputPath("calibration-accepted.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Stop camera", exact: true }).click();
  await expect(page.getByTestId("imu-tilt")).toHaveText("—");
  await expect(page.getByText("NO LIVE DATA", { exact: true })).toBeVisible();
  await expect(page.getByTestId("point-cloud-coordinate-frame")).toContainText(
    "Camera coordinates",
  );
});

test("disconnect clears live values; leaving calibration releases the camera", async ({
  page,
}) => {
  const state = await setup(page);
  await start(page);
  await page.evaluate(() =>
    window.dispatchEvent(
      new CustomEvent("calibration:test", { detail: { error: true } }),
    ),
  );
  await expect(page.getByTestId("imu-tilt")).toHaveText("—");
  await expect(
    page.getByRole("alert").filter({ hasText: "Camera updates disconnected" }),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "RGBD recording" })
    .click();
  await expect.poll(() => state.stopped).toBe(1);
});

test("narrow calibration layout keeps controls and coefficients within the viewport", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  await start(page);
  await page.evaluate(
    (data) =>
      window.dispatchEvent(
        new CustomEvent("calibration:test", { detail: data }),
      ),
    {
      ...live,
      revision: 3,
      calibration: {
        id: attemptId,
        status: "accepted",
        elapsed_seconds: 10,
        result,
      },
      saved: {
        path: "/workspace/3D-PDSE/outputs/calibrations/accepted.json",
        result,
        orientation_matches: true,
        orientation_change_degrees: 0,
      },
    },
  );
  await expect(page.getByText("1472.799", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await expect(
    page.getByRole("button", { name: "Calibrate floor (10 s)" }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("calibration-mobile.png"),
    fullPage: true,
  });
});
