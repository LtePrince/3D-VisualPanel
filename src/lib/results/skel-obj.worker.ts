import { parseSkelObj } from "./skel-obj";

self.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
  try {
    const mesh = parseSkelObj(data);
    self.postMessage(mesh, {
      transfer: [mesh.positions.buffer, mesh.indices.buffer],
    });
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : "Cannot parse SKEL mesh.",
    });
  }
};
