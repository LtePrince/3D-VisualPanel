import type { Resource } from "@/types/resources";
export function fileSize(bytes: number) {
  return bytes >= 1024 ** 3
    ? `${(bytes / 1024 ** 3).toFixed(2)} GB`
    : bytes >= 1024 ** 2
      ? `${(bytes / 1024 ** 2).toFixed(1)} MB`
      : `${(bytes / 1024).toFixed(1)} KB`;
}
export function downloadUrl(
  resource: Resource,
  serviceUrl: string,
  directory: string,
) {
  return `${serviceUrl}/api/v1/resources/file?${new URLSearchParams({ directory, path: resource.path })}`;
}
