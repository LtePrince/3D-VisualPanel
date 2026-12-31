import type { Settings } from "@/types/results";
import type { RigRecordingKind } from "@/types/rig";

export const RIG_SYNC_DEFAULTS = {
  offset_us: 160,
  exposure_us: 8000,
};

export const RIG_DESTINATIONS = {
  rig_recording: "videos",
  rig_photo: "photos",
} satisfies Record<RigRecordingKind, string>;

export const RIG_PREVIEW_SETTINGS = {
  color: "1080p",
  depth: "NFOV_UNBINNED",
  fps: 15,
  tolerance_us: 1000,
} as const;

export const DEFAULT_SETTINGS: Settings = {
  serviceUrl: "http://localhost:8000",
  resourceDir: "outputs",
  device: "cuda",
  gpuIndex: 0,
  timeoutMs: 60000,
  maxFrames: 0,
  showPoints: true,
  showBones: true,
  showGrid: true,
  minConfidence: 0,
};
export const SETTINGS_KEY = "pdse-panel.settings.v1";
export function validateSettings(s: Settings): Settings {
  if (typeof s.resourceDir !== "string" || !s.resourceDir.trim())
    throw Error("Enter a backend resource directory.");
  const url = new URL(s.serviceUrl);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw Error(
      "Enter an HTTP(S) service URL without credentials, query, or fragment.",
    );
  if (!["cpu", "cuda"].includes(s.device)) throw Error("Select CPU or CUDA.");
  if (!Number.isInteger(s.gpuIndex) || s.gpuIndex < 0)
    throw Error("GPU index must be a nonnegative integer.");
  if (!Number.isInteger(s.timeoutMs) || s.timeoutMs < 1000)
    throw Error("SDK timeout must be at least 1000 ms.");
  if (!Number.isInteger(s.maxFrames) || s.maxFrames < 0)
    throw Error("Capture limit must be a nonnegative integer.");
  if (
    !Number.isInteger(s.minConfidence) ||
    s.minConfidence < 0 ||
    s.minConfidence > 3
  )
    throw Error("Invalid confidence level.");
  if (
    ![s.showPoints, s.showBones, s.showGrid].every(
      (v) => typeof v === "boolean",
    )
  )
    throw Error("Invalid display settings.");
  return {
    ...s,
    resourceDir: s.resourceDir.trim(),
    serviceUrl: s.serviceUrl.replace(/\/+$/, ""),
  };
}
