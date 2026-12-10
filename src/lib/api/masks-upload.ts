import { storedFolderZip } from "./folder-upload";

export async function masksFolderUpload(
  files: File[],
  signal: AbortSignal,
): Promise<File> {
  signal.throwIfAborted();
  const folder = files[0]?.webkitRelativePath.split("/")[0];
  if (
    !folder ||
    files.some((file) => file.webkitRelativePath.split("/")[0] !== folder)
  )
    throw Error("Choose one complete masks folder.");
  const entries = files.map((file) => ({
    file,
    name: file.webkitRelativePath.slice(folder.length + 1),
  }));
  const index = entries.find((entry) => entry.name === "index.json")?.file;
  if (!index) throw Error("Incomplete masks folder; missing index.json.");
  if (
    index.size > 50 * 1024 ** 2 ||
    files.some((file) => !file.size) ||
    files.reduce((total, file) => total + file.size, 0) > 512 * 1024 ** 2
  )
    throw Error(
      "Masks files must be nonempty; the folder is limited to 512 MB and its index to 50 MB.",
    );
  let data;
  try {
    data = JSON.parse(await index.text());
  } catch {
    throw Error("Invalid masks index JSON.");
  }
  signal.throwIfAborted();
  if (
    data?.schema_version !== "pdse.body-masks.v1" ||
    !Array.isArray(data.frames) ||
    !["completed", "partial"].includes(data.summary?.status)
  )
    throw Error("Unsupported or incomplete masks index.");
  const expected = new Set<string>(["index.json"]);
  for (const frame of data.frames) {
    if (
      frame?.mask_status === "available" &&
      Number.isSafeInteger(frame.frame_id) &&
      frame.frame_id >= 0 &&
      frame.mask?.file ===
        `frames/${String(frame.frame_id).padStart(8, "0")}.raw.zlib`
    )
      expected.add(frame.mask.file);
    else if (
      !["missing_depth", "unavailable"].includes(frame?.mask_status) ||
      frame.mask !== null
    )
      throw Error("Invalid masks frame index.");
  }
  const names = new Set(entries.map((entry) => entry.name));
  if (
    names.size !== entries.length ||
    names.size !== expected.size ||
    [...expected].some((name) => !names.has(name))
  )
    throw Error("Masks folder contains missing, extra or duplicate files.");
  return storedFolderZip(entries, `${folder}.zip`, signal);
}
