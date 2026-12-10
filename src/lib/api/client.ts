import type { Job, Resource } from "@/types/resources";
import type { Settings } from "@/types/results";
import { photoFolderUpload } from "./photo-upload";
import { masksFolderUpload } from "./masks-upload";
export function apiUrl(
  settings: Settings,
  route: string,
  query: Record<string, string> = {},
) {
  const params = new URLSearchParams({
    directory: settings.resourceDir,
    ...query,
  });
  return `${settings.serviceUrl}/api/v1${route}?${params}`;
}
export async function api<T>(
  settings: Settings,
  route: string,
  options: RequestInit = {},
  query: Record<string, string> = {},
): Promise<T> {
  const res = await fetch(apiUrl(settings, route, query), {
    ...options,
    signal: options.signal ?? AbortSignal.timeout(10000),
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
    cache: "no-store",
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw Error(
      typeof data.detail === "string"
        ? data.detail
        : JSON.stringify(data.detail || `HTTP ${res.status}`),
    );
  }
  return res.json();
}
export const listResources = (settings: Settings, signal?: AbortSignal) =>
  api<{ directory: string; items: Resource[] }>(settings, "/resources", {
    signal,
  });
export const inspectResource = (settings: Settings, path: string) =>
  api<Resource>(settings, "/resources/inspect", {}, { path });
export const readResource = (
  settings: Settings,
  path: string,
  signal?: AbortSignal,
) => api<unknown>(settings, "/resources/file", { signal }, { path });
export const deleteResource = (settings: Settings, path: string) =>
  api(settings, "/resources/file", {
    method: "DELETE",
    body: JSON.stringify({ path }),
  });
export const listJobs = (settings: Settings, signal?: AbortSignal) =>
  api<Job[]>(settings, "/jobs", { signal });
export const stopJob = (settings: Settings, id: string) =>
  api<Job>(settings, `/jobs/${id}/stop`, { method: "POST" });
export async function uploadSelection(
  settings: Settings,
  files: File[],
  kind: Resource["kind"],
  signal: AbortSignal,
  progress: (percent: number) => void,
): Promise<Resource> {
  if (!files.length) throw Error("Choose a file or photo folder.");
  const file =
    kind === "photo"
      ? await photoFolderUpload(files, signal)
      : kind === "masks"
        ? await masksFolderUpload(files, signal)
        : files[0];
  return upload(settings, file, signal, progress, kind);
}
export function upload(
  settings: Settings,
  file: File,
  signal: AbortSignal,
  progress: (percent: number) => void,
  kind?: Resource["kind"],
): Promise<Resource> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(
      "POST",
      apiUrl(settings, "/resources/upload", {
        filename: file.name,
        ...(kind === "masks" ? { resource_kind: "masks" } : {}),
      }),
    );
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) progress(Math.round((e.loaded / e.total) * 100));
    };
    const abort = () => xhr.abort();
    signal.addEventListener("abort", abort, { once: true });
    xhr.onloadend = () => signal.removeEventListener("abort", abort);
    xhr.onerror = () =>
      reject(
        Error(
          "Cannot reach PDSE. Check its URL, Docker port mapping and allowed browser origin.",
        ),
      );
    xhr.onabort = () =>
      reject(new DOMException("Upload cancelled", "AbortError"));
    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) resolve(data);
        else reject(Error(data.detail || `Upload failed (${xhr.status}).`));
      } catch {
        reject(Error("Invalid upload response."));
      }
    };
    if (signal.aborted) {
      signal.removeEventListener("abort", abort);
      reject(new DOMException("Upload cancelled", "AbortError"));
      return;
    }
    xhr.send(file);
  });
}
