import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { deflateSync } from "node:zlib";
import { masksFolderUpload } from "../src/lib/api/masks-upload";
import { photoFolderUpload } from "../src/lib/api/photo-upload";
import { matchAnalysisResources } from "../src/lib/analysis/resources";
import type { Resource } from "../src/types/resources";

const encoded = deflateSync(Buffer.from([0]));
const index = {
  schema_version: "pdse.body-masks.v1",
  coordinate_system: "depth_image",
  format: "CUSTOM8",
  background_label: 255,
  compression: "zlib",
  source_file: "/workspace/videos/back.mkv",
  keypoints_file: "/workspace/json/back-keypoints-ab12cd34.json",
  input_type: "rgbd_recording",
  frames: [
    {
      frame_id: 0,
      timestamp_usec: 100,
      status: "detected",
      body_ids: [7],
      mask_status: "available",
      mask: {
        file: "frames/00000000.raw.zlib",
        width: 1,
        height: 1,
        stride_bytes: 1,
        timestamp_usec: 100,
        size_bytes: encoded.length,
        decoded_size_bytes: 1,
        sha256: createHash("sha256")
          .update(Buffer.from([0]))
          .digest("hex"),
      },
    },
  ],
  summary: {
    captures_read: 1,
    frames_with_masks: 1,
    unavailable_masks: 0,
    status: "completed",
  },
};
function file(path: string, bytes: string | Uint8Array): File {
  const item = new File(
    [typeof bytes === "string" ? bytes : Uint8Array.from(bytes)],
    path.split("/").pop()!,
  );
  Object.defineProperty(item, "webkitRelativePath", { value: path });
  return item;
}
const folder = "back-masks-ab12cd34";
const files = () => [
  file(`${folder}/index.json`, JSON.stringify(index)),
  file(`${folder}/frames/00000000.raw.zlib`, encoded),
];

test("browser mask ZIP imports through backend validation with unchanged bytes and mapping", async () => {
  const upload = await masksFolderUpload(files(), new AbortController().signal);
  expect(upload.name).toBe(folder + ".zip");
  const output = execFileSync(
    "python3",
    [
      "-c",
      String.raw`
import json, sys, tempfile, zlib
from pathlib import Path
from pdse.utils.storage.mask_resources import import_mask_archive, mask_group
with tempfile.TemporaryDirectory() as temporary:
    archive = Path(temporary) / "upload.zip"
    archive.write_bytes(sys.stdin.buffer.read())
    destination = Path(temporary) / "group"
    import_mask_archive(archive, destination)
    metadata, files = mask_group(destination, verify=True)
    print(json.dumps({"frame": metadata["frames"][0]["frame_id"],
                      "body_ids": metadata["frames"][0]["body_ids"],
                      "bytes": list(zlib.decompress(files[1].read_bytes()))}))
`,
    ],
    {
      input: Buffer.from(await upload.arrayBuffer()),
      env: { ...process.env, PYTHONPATH: resolve("../3D-PDSE/src") },
    },
  );
  expect(JSON.parse(output.toString())).toEqual({
    frame: 0,
    body_ids: [7],
    bytes: [0],
  });
});

test("mask folder selection rejects missing, extra, mixed and unsafe files", async () => {
  const selected = files();
  for (const invalid of [
    selected.slice(0, 1),
    selected.slice(1),
    [...selected, file(`${folder}/note.txt`, "extra")],
    [...selected, file(`other/frames/00000001.raw.zlib`, encoded)],
    [...selected, selected[1]],
  ])
    await expect(
      masksFolderUpload(invalid, new AbortController().signal),
    ).rejects.toThrow();
  const badIndex = {
    ...index,
    frames: [
      {
        ...index.frames[0],
        mask: { ...index.frames[0].mask, file: "../outside" },
      },
    ],
  };
  await expect(
    masksFolderUpload(
      [file(`${folder}/index.json`, JSON.stringify(badIndex)), selected[1]],
      new AbortController().signal,
    ),
  ).rejects.toThrow("frame index");
  const controller = new AbortController();
  controller.abort();
  await expect(
    masksFolderUpload(selected, controller.signal),
  ).rejects.toThrow();
});

test("shared ZIP packing retains the existing four-file photo transfer", async () => {
  const selected = [
    "color.jpg",
    "depth.raw",
    "infrared.raw",
    "metadata.json",
  ].map((name) => file(`photo/${name}`, "original " + name));
  const upload = await photoFolderUpload(
    selected,
    new AbortController().signal,
  );
  const output = execFileSync(
    "python3",
    [
      "-c",
      "import io,json,sys,zipfile; z=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())); print(json.dumps({name:z.read(name).decode() for name in z.namelist()}))",
    ],
    { input: Buffer.from(await upload.arrayBuffer()) },
  );
  expect(JSON.parse(output.toString())).toEqual(
    Object.fromEntries(
      selected.map((item) => [item.name, "original " + item.name]),
    ),
  );
});

function resource(
  kind: Resource["kind"],
  name: string,
  modified = 1,
): Resource {
  return {
    id: name,
    kind,
    name,
    modified,
    path: `/workspace/outputs/${kind}/${name}`,
    valid: true,
    error: null,
    size: 100,
  };
}

test("Analysis matches literal resource names and prefers the JSON paired with newest masks", () => {
  const source = resource("video", "back[1].mkv");
  const first = resource("json", "back[1]-keypoints-ab12cd34.json", 10);
  const newer = resource("json", "back[1]-keypoints-ef56ab78.json", 20);
  const masks = {
    ...resource("masks", "back[1]-masks-ab12cd34", 30),
    keypoints_file: first.path,
  };
  const old = {
    ...resource("masks", "back[1]-masks-ef56ab78", 5),
    keypoints_file: newer.path,
  };
  const unrelated = resource("masks", "back1-masks-ab12cd34", 100);
  const invalid = {
    ...resource("masks", "back[1]-masks-invalid", 200),
    valid: false,
  };
  const items = [first, newer, masks, old, unrelated, invalid];
  const before = items.slice();
  expect(matchAnalysisResources(source, items)).toEqual({
    masks,
    keypoints: first,
  });
  expect(items).toEqual(before);
  expect(
    matchAnalysisResources(
      source,
      items.filter((item) => item !== first),
    ).keypoints,
  ).toBeNull();
  expect(matchAnalysisResources(source, [first, newer])).toEqual({
    masks: null,
    keypoints: newer,
  });
});

test("Analysis preserves complete photo names, excludes other sources and clears missing selections", () => {
  const source = resource("photo", "standing.v2");
  const keypoints = {
    ...resource("json", "standing-keypoints-ab12cd34.json"),
    source_file: source.path,
  };
  const masks = {
    ...resource("masks", "standing.v2-masks-ab12cd34"),
    keypoints_file: keypoints.path,
    source_file: source.path,
  };
  const other = {
    ...resource("masks", "standing.v2-masks-ef56ab78", 100),
    source_file: "/workspace/photos/other",
  };
  expect(matchAnalysisResources(source, [keypoints, masks, other])).toEqual({
    masks,
    keypoints,
  });
  expect(matchAnalysisResources(null, [keypoints, masks])).toEqual({
    masks: null,
    keypoints: null,
  });
  expect(matchAnalysisResources(source, [])).toEqual({
    masks: null,
    keypoints: null,
  });
});
