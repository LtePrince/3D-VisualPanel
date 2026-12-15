import type { CalibrationSnapshot } from "@/types/calibration";
import type { Job } from "@/types/resources";
import type { Settings } from "@/types/results";
import { parseCalibrationSnapshot, parseFloorReferences } from "./calibration";
import { api, apiResponse, apiUrl } from "./client";

type Capture = { name: string; color: string; depth: string } & (
  | { kind: "photo"; delay: number; count: number }
  | { kind: "recording"; duration: number; fps: number }
);

export function startCapture(settings: Settings, { kind, ...input }: Capture) {
  return api<Job>(settings, `/jobs/${kind}`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

type Inference = {
  path: string;
  inputKind: "photo" | "video";
  device: Settings["device"];
  gpu: number;
  limit: number;
  timeout: number;
};

export function startInference(
  settings: Settings,
  { path, inputKind, device, gpu, limit, timeout }: Inference,
) {
  return api<Job>(settings, "/jobs/inference", {
    method: "POST",
    body: JSON.stringify({
      path,
      device,
      gpu_index: gpu,
      max_frames: inputKind === "photo" ? 1 : limit,
      timeout_ms: timeout,
    }),
  });
}

export const startCalibration = (settings: Settings) =>
  api<Job>(settings, "/jobs/calibration", { method: "POST" });

export const calibrateFloor = (settings: Settings, id: string) =>
  api<{ id: string }>(settings, `/jobs/${id}/calibrate`, { method: "POST" });

export const calibrationResultUrl = (settings: Settings, id: string) =>
  apiUrl(settings, `/jobs/${id}/calibration/result`);

export async function listFloorReferences(
  settings: Settings,
  signal: AbortSignal,
) {
  return parseFloorReferences(
    await api<unknown>(settings, "/calibrations", { signal }),
  );
}

export async function readCalibration(
  settings: Settings,
  id: string,
  signal: AbortSignal,
) {
  const response = await apiResponse(settings, `/jobs/${id}/calibration`, {
    signal,
  });
  return parseCalibrationSnapshot(await response.text());
}

export function watchCalibration(
  settings: Settings,
  id: string,
  receive: (data: CalibrationSnapshot) => void,
  fail: (message: string) => void,
) {
  const stream = new EventSource(
    apiUrl(settings, `/jobs/${id}/calibration/events`),
  );
  stream.addEventListener("calibration-update", (event) => {
    let data: CalibrationSnapshot;
    try {
      data = parseCalibrationSnapshot((event as MessageEvent<string>).data);
      if (data.session_id !== id) throw Error("Unexpected camera session");
    } catch {
      fail("Invalid camera data received. Stop the camera and reconnect.");
      return;
    }
    if (!["running", "stopping"].includes(data.job_status)) stream.close();
    receive(data);
  });
  stream.onerror = () => fail("Camera updates disconnected. Reconnecting…");
  return () => stream.close();
}
