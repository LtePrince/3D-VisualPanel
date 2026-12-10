// Preserve original file bytes and relative names in one stored ZIP, without dependencies.
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let crc = index;
  for (let bit = 0; bit < 8; bit++)
    crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  return crc >>> 0;
});
function checksum(data: ArrayBuffer) {
  let crc = 0xffffffff;
  for (const byte of new Uint8Array(data))
    crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}
function header(length: number, signature: number) {
  const bytes = new Uint8Array(length),
    view = new DataView(bytes.buffer);
  view.setUint32(0, signature, true);
  return { bytes, view };
}

export async function storedFolderZip(
  entries: { file: File; name: string }[],
  filename: string,
  signal: AbortSignal,
): Promise<File> {
  if (entries.length > 65535)
    throw Error("Folder exceeds the 65,535-file ZIP limit.");
  const contents: BlobPart[] = [],
    directory: BlobPart[] = [];
  let offset = 0,
    directorySize = 0;
  for (const { file, name: path } of entries) {
    signal.throwIfAborted();
    const name = new TextEncoder().encode(path),
      crc = checksum(await file.arrayBuffer());
    signal.throwIfAborted();
    if (
      name.length > 65535 ||
      file.size > 0xffffffff ||
      offset + file.size + name.length + 30 > 0xffffffff
    )
      throw Error("Folder exceeds the ZIP size limit.");
    const local = header(30, 0x04034b50);
    local.view.setUint16(4, 20, true);
    local.view.setUint16(6, 0x800, true);
    local.view.setUint16(12, 0x21, true);
    local.view.setUint32(14, crc, true);
    local.view.setUint32(18, file.size, true);
    local.view.setUint32(22, file.size, true);
    local.view.setUint16(26, name.length, true);
    contents.push(local.bytes, name, file);
    const entry = header(46, 0x02014b50);
    entry.view.setUint16(4, 20, true);
    entry.view.setUint16(6, 20, true);
    entry.view.setUint16(8, 0x800, true);
    entry.view.setUint16(14, 0x21, true);
    entry.view.setUint32(16, crc, true);
    entry.view.setUint32(20, file.size, true);
    entry.view.setUint32(24, file.size, true);
    entry.view.setUint16(28, name.length, true);
    entry.view.setUint32(42, offset, true);
    directory.push(entry.bytes, name);
    directorySize += entry.bytes.length + name.length;
    offset += local.bytes.length + name.length + file.size;
  }
  const end = header(22, 0x06054b50);
  end.view.setUint16(8, entries.length, true);
  end.view.setUint16(10, entries.length, true);
  end.view.setUint32(12, directorySize, true);
  end.view.setUint32(16, offset, true);
  return new File([...contents, ...directory, end.bytes], filename, {
    type: "application/zip",
  });
}
