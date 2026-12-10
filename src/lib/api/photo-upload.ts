import { storedFolderZip } from "./folder-upload";

const PHOTO_FILES = ["color.jpg", "depth.raw", "infrared.raw", "metadata.json"];

export async function photoFolderUpload(
  files: File[],
  signal: AbortSignal,
): Promise<File> {
  const folder = files[0]?.webkitRelativePath.split("/")[0];
  if (!folder) throw Error("Choose one RGBD photo folder.");
  const images = PHOTO_FILES.map((name) => {
    const file = files.find(
      (item) => item.webkitRelativePath === `${folder}/${name}`,
    );
    if (!file) throw Error(`Incomplete RGBD photo; missing ${name}.`);
    return file;
  });
  if (files.some((file) => file.webkitRelativePath.split("/")[0] !== folder))
    throw Error("Choose one RGBD photo folder at a time.");
  if (
    images.some((file) => file.size === 0) ||
    images[3].size > 1024 ** 2 ||
    images.slice(0, 3).reduce((size, file) => size + file.size, 0) >
      64 * 1024 ** 2
  )
    throw Error(
      "Photo files must be nonempty; image data is limited to 64 MB and metadata to 1 MB.",
    );
  return storedFolderZip(
    images.map((file) => ({ file, name: file.name })),
    `${folder}.zip`,
    signal,
  );
}
