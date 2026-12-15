import type { Settings } from "@/types/results";
import type { RgbSource } from "@/types/skeleton";
import { apiUrl } from "./client";

export const photoPreviewUrl = (
  settings: Settings,
  path: string,
  attempt: number,
) =>
  apiUrl(settings, "/resources/photo/preview", {
    path,
    retry: String(attempt),
  });

export const rgbPreviewUrl = (settings: Settings, source: RgbSource) =>
  apiUrl(settings, "/resources/rgb/preview", {
    path: source.path,
    frame_id: String(source.frame_id),
    timestamp_usec: String(source.timestamp_usec),
    camera_calibration_id: source.camera_calibration_id,
  });

export const recordingPreviewUrl = (settings: Settings, jobId: string) =>
  apiUrl(settings, `/jobs/${jobId}/preview`);

export async function readPreviewImage(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal, cache: "no-store" });
  if (!response.ok)
    throw Error(
      response.status === 404
        ? "Waiting for a live RGB frame…"
        : "Preview unavailable. Check the recording job.",
    );
  const type = response.headers.get("content-type")?.split(";")[0].trim();
  if (type?.toLowerCase() !== "image/jpeg")
    throw Error("The service did not return a camera image.");
  return response.blob();
}
