import { expect, test, type Page } from "@playwright/test";
import type { Job } from "../src/types/resources";
import type { RigRecordingRequest } from "../src/types/rig";
import {
  calibrationId,
  defaults,
  directory,
  primary,
  secondary,
  savedCalibration,
  setupRigFeed,
} from "./fixtures/rig";

const id = "7".repeat(32);

async function recording(page: Page) {
  const { rgb_a, rgb_b, publish } = await setupRigFeed(page);
  const state = {
    devices: [primary, secondary],
    calibrations: [] as ReturnType<typeof savedCalibration>[],
    scans: 0,
    posts: [] as { path: string; input: RigRecordingRequest }[],
    polls: 0,
    previewUnavailable: false,
    stops: 0,
    unexpected: [] as string[],
  };
  const jobs: Job[] = [];
  await page.route("**/api/v1/**", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.slice("/api/v1".length);
    const post = request.method() === "POST";
    if (path === "/resources")
      return route.fulfill({ json: { directory, items: [] } });
    if (path === "/jobs") return route.fulfill({ json: jobs });
    if (path === "/rigs")
      return route.fulfill({
        json: { directory, captures: [], calibrations: state.calibrations },
      });
    if (path === "/rigs/devices") {
      state.scans++;
      return route.fulfill({ json: { devices: state.devices } });
    }
    if (
      post &&
      (path === "/jobs/rig-recording" || path === "/jobs/rig-photo")
    ) {
      const input: RigRecordingRequest = request.postDataJSON();
      state.posts.push({ path, input });
      const photo = path === "/jobs/rig-photo";
      jobs.unshift({
        id,
        directory,
        filename: `${input.name}_dual_${input.color}_${input.depth}${photo ? "" : `_${input.fps}fps`}-${id.slice(0, 8)}`,
        created: 170,
        kind: photo ? "rig_photo" : "rig_recording",
        status: "running",
        error: null,
        elapsed_seconds: 0,
        source_id: null,
        output_id: null,
        calibration_id: null,
        captures_read: 0,
        duration: "duration" in input ? input.duration : null,
        photo_count: "count" in input ? input.count : null,
        delay: "delay" in input ? input.delay : null,
      });
      return route.fulfill({ status: 202, json: jobs[0] });
    }
    if (post && path === `/jobs/${id}/stop`) {
      state.stops++;
      jobs[0].status = "stopping";
      return route.fulfill({ json: jobs[0] });
    }
    if (
      path === `/jobs/${id}/rig-preview` &&
      url.searchParams.get("include_rgb") === "true"
    ) {
      state.polls++;
      if (state.polls === 1) return route.fulfill({ status: 204 });
      if (state.previewUnavailable) return route.fulfill({ status: 503 });
      const { master_serial, subordinate_serial, offset_us, tolerance_us } =
        state.posts[0].input;
      return route.fulfill({
        json: {
          mode: "rgb",
          serial_a: master_serial,
          serial_b: subordinate_serial,
          rgb_a,
          rgb_b,
          updated: Date.now() / 1000,
          synchronized: true,
          skew_us: 51,
          depth_skew_us: 51,
          color_skew_us: -39,
          offset_us,
          tolerance_us,
          calibration_id: null,
          points_a: [],
          points_b: [],
        },
      });
    }
    state.unexpected.push(path);
    return route.fulfill({ status: 404 });
  });
  await page.goto("/recording");
  await expect(
    page.getByText(`${directory}/videos/`, { exact: true }),
  ).toBeVisible();
  return {
    state,
    dual: page.getByRole("switch", { name: "Dual camera mode" }),
    master: page.getByRole("combobox", { name: "A · Master" }),
    subordinate: page.getByRole("combobox", { name: "B · Subordinate" }),
    rescan: page.getByRole("button", { name: "Rescan cameras" }),
    start: page.getByRole("button", { name: "Start recording", exact: true }),
    images: page.getByRole("img", { name: /Live camera [AB]/ }),
    update: (patch: Partial<Job>) => publish(Object.assign(jobs[0], patch)),
  };
}

test("camera mode leads the two-column recording form and switching preserves single-camera settings", async ({
  page,
}) => {
  const { state, dual, start } = await recording(page);
  await expect(dual).not.toBeChecked();
  await expect(start).toBeEnabled();
  expect(state.scans).toBe(0);
  const color = page.getByLabel("Color resolution");
  const depth = page.getByLabel("Depth mode");
  const fps = page.getByLabel("Frame rate");
  const left = [dual, page.getByLabel("Wall-clock duration"), depth];
  const right = [page.getByLabel("Recording name"), color, fps];
  let previousY = 0;
  for (const [i, control] of left.entries()) {
    const first = (await control.boundingBox())!;
    const second = (await right[i].boundingBox())!;
    expect(first.y).toBeGreaterThan(previousY);
    expect(Math.abs(first.y - second.y)).toBeLessThan(first.height);
    expect(second.x).toBeGreaterThan(first.x + first.width);
    previousY = first.y + first.height;
  }
  const destination = (await page
    .getByText(`${directory}/videos/`, { exact: true })
    .boundingBox())!;
  expect(destination.y).toBeGreaterThan(previousY);
  expect(destination.x).toBeGreaterThanOrEqual((await fps.boundingBox())!.x);
  await expect(color).toHaveValue("720p");
  await fps.selectOption("30");
  await dual.click();
  await expect(start).toBeEnabled();
  await expect(color).toHaveValue("1080p");
  await expect(fps).toHaveValue("15");
  await expect(
    page.getByText(`${directory}/videos/`, { exact: true }),
  ).toBeVisible();
  await dual.click();
  await expect(color).toHaveValue("720p");
  await expect(fps).toHaveValue("30");
  expect(state.posts).toEqual([]);
});

test("dual recording follows calibrated serials after USB reordering, previews both streams and stops once", async ({
  page,
}, testInfo) => {
  const { state, dual, start, master, subordinate, rescan, images, update } =
    await recording(page);
  state.calibrations.push(
    savedCalibration({ capture_id: "5".repeat(32), square_mm: 35 }, 12),
  );
  state.devices = [
    { ...primary, index: 1 },
    { ...secondary, index: 0 },
  ];
  await dual.click();
  await expect(master).toHaveValue("1");
  await expect(subordinate).toHaveValue("0");
  await expect(master.locator('option[value="0"]')).toBeDisabled();
  await expect(subordinate.locator('option[value="1"]')).toBeDisabled();
  await page.getByLabel("Recording name").fill("standing");
  await page.getByLabel("Wall-clock duration").fill("32");
  await page.getByText("Camera and sync settings").click();
  await page.getByLabel("Exposure").fill("8600");
  await page.getByLabel("B delay").fill("280");
  await start.click();
  await expect(images).toHaveCount(2);
  for (const image of await images.all())
    await expect(image).toHaveJSProperty("naturalWidth", 160);
  await expect(page.getByText("PAIRED", { exact: true })).toBeVisible();
  expect(state.posts).toEqual([
    {
      path: "/jobs/rig-recording",
      input: {
        ...defaults,
        master_index: 1,
        subordinate_index: 0,
        name: "standing",
        duration: 32,
        exposure_us: 8600,
        offset_us: 280,
      },
    },
  ]);
  await expect(start).toBeHidden();
  for (const control of [dual, master, subordinate, rescan])
    await expect(control).toBeDisabled();
  await update({ captures_read: 120, elapsed_seconds: 8 });
  await expect(
    page.getByText("120 synchronized pairs", { exact: false }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("recording-dual.png"),
    fullPage: true,
  });
  await page
    .locator(".recording-form")
    .getByRole("button", { name: "Stop & save recording" })
    .click();
  await expect(page.getByRole("button", { name: "Stopping…" })).toBeDisabled();
  const folder = "standing_dual_1080p_NFOV_UNBINNED_15fps-77777777";
  await update({
    status: "completed",
    output_id: id,
    calibration_id: calibrationId,
  });
  await expect(start).toBeEnabled();
  await expect(images).toHaveCount(0);
  await expect(
    page.getByText(`${directory}/videos/${folder}/`, { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(`Calibration ${calibrationId}`, { exact: false }),
  ).toBeVisible();
  expect(state.stops).toBe(1);
  expect(state.unexpected).toEqual([]);
});

test("paired photos use the chosen roles, interval and pair count without creating a board sequence", async ({
  page,
}, testInfo) => {
  const { state, dual, master, subordinate, images, update } =
    await recording(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await dual.click();
  await page.getByRole("switch", { name: "Photo mode" }).click();
  await page.getByRole("button", { name: "Swap roles" }).click();
  await expect(master).toHaveValue("1");
  await expect(subordinate).toHaveValue("0");
  await expect(
    page.getByText(`${directory}/photos/`, { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Photo name").fill("sample");
  await page.getByLabel("Capture interval").fill("3");
  await page.getByLabel("Photo count").fill("4");
  await page.getByRole("button", { name: "Take photo", exact: true }).click();
  await expect(page.getByRole("button", { name: "Stop photos" })).toBeEnabled();
  await expect(images).toHaveCount(2);
  expect(state.posts).toEqual([
    {
      path: "/jobs/rig-photo",
      input: {
        ...defaults,
        name: "sample",
        delay: 3,
        count: 4,
        master_index: 1,
        master_serial: secondary.serial_number,
        subordinate_index: 0,
        subordinate_serial: primary.serial_number,
      },
    },
  ]);
  await update({ captures_read: 2 });
  await expect(page.getByText(/2\/4 photo pairs captured/)).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("recording-paired-photos-mobile.png"),
    fullPage: true,
  });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await update({ status: "completed", output_id: id, captures_read: 4 });
  await expect(images).toHaveCount(0);
  await expect(
    page.getByText(
      `${directory}/photos/sample_dual_1080p_NFOV_UNBINNED-77777777/`,
      { exact: true },
    ),
  ).toBeVisible();
  await expect(page.locator(".job-card")).toContainText(
    /No matching calibration/i,
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  expect(state.unexpected).toEqual([]);
});

test("missing or duplicate cameras block dual recording, failure releases the form and does not publish an output", async ({
  page,
}) => {
  const { state, dual, rescan, master, start, images, update } =
    await recording(page);
  state.devices = [primary];
  await dual.click();
  await expect(master).toHaveValue("0");
  await expect(start).toBeDisabled();
  state.devices = [primary, { ...primary, index: 1 }];
  await rescan.click();
  await expect(
    page.getByText(/Invalid or duplicate camera identity/),
  ).toBeVisible();
  await expect(start).toBeDisabled();
  state.devices = [primary, secondary];
  await rescan.click();
  await start.click();
  await expect(images).toHaveCount(2);
  state.previewUnavailable = true;
  const notice = page.getByText("Dual-camera preview unavailable.");
  await expect(notice).toBeVisible();
  await expect(images).toHaveCount(0);
  state.previewUnavailable = false;
  await expect(images).toHaveCount(2);
  await expect(notice).toBeHidden();
  await update({ status: "failed", error: "Camera B timed out" });
  await expect(page.getByText("Camera B timed out")).toBeVisible();
  await expect(start).toBeEnabled();
  await expect(images).toHaveCount(0);
  await expect(
    page.getByText(
      `${directory}/videos/femto-bolt_dual_1080p_NFOV_UNBINNED_15fps-77777777/`,
      { exact: true },
    ),
  ).toHaveCount(0);
  expect(state.posts).toHaveLength(1);
});

test("reloading reconnects to an active dual photo job and stopping retains its saved pairs", async ({
  page,
}) => {
  const { state, dual, images, update } = await recording(page);
  await dual.click();
  await page.getByRole("switch", { name: "Photo mode" }).click();
  await page.getByLabel("Photo name").fill("resume-me");
  await page.getByLabel("Capture interval").fill("2");
  await page.getByLabel("Photo count").fill("6");
  await page.getByRole("button", { name: "Take photo", exact: true }).click();
  await expect(images).toHaveCount(2);
  await update({ captures_read: 3 });
  const scans = state.scans;
  await page.reload();
  await expect(page.getByText(/3\/6 photo pairs captured/)).toBeVisible();
  await expect(images).toHaveCount(2);
  await expect(dual).toBeChecked();
  await expect(page.getByRole("switch", { name: "Photo mode" })).toBeChecked();
  const folder = "resume-me_dual_1080p_NFOV_UNBINNED-77777777";
  await expect(page.getByLabel("Photo name")).toHaveValue(folder);
  await expect(page.getByLabel("Capture interval")).toHaveValue("2");
  await expect(page.getByLabel("Photo count")).toHaveValue("6");
  for (const { serial_number } of state.devices)
    await expect(
      page.getByRole("region", { name: "Camera preview" }),
    ).toContainText(serial_number);
  expect(state.posts).toHaveLength(1);
  expect(state.scans).toBe(scans);
  expect(state.stops).toBe(0);
  await page.getByRole("button", { name: "Stop photos" }).click();
  await expect(page.getByRole("button", { name: "Stopping…" })).toBeDisabled();
  await update({ status: "cancelled", output_id: id });
  await expect(
    page.getByText(`${directory}/photos/${folder}/`, { exact: true }),
  ).toBeVisible();
  await expect(images).toHaveCount(0);
  expect(state.stops).toBe(1);
});
