import type { MeshData } from "../../types/skeleton";

const decimal = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

/** PDSE writes only millimetre vertices and positive, one-based triangles. */
export function parseSkelObj(bytes: ArrayBuffer): MeshData {
  const lines = new TextDecoder("utf-8", { fatal: true })
    .decode(bytes)
    .split("\n");
  let vertices = 0,
    faces = 0;
  for (const line of lines) {
    const first = line.trimStart()[0];
    if (first === "v") vertices++;
    else if (first === "f") faces++;
    else if (first && first !== "#") throw Error("Unsupported OBJ record.");
  }
  if (!vertices || !faces) throw Error("Empty SKEL mesh.");
  const positions = new Float32Array(3 * vertices);
  const indices = new Uint32Array(3 * faces);
  let vertex = 0,
    face = 0;
  for (const line of lines) {
    const row = line.trim();
    if (!row || row.startsWith("#")) continue;
    const fields = row.split(/\s+/);
    if (fields.length !== 4 || (fields[0] !== "v" && fields[0] !== "f"))
      throw Error("Expected OBJ vertices and triangular faces.");
    for (let i = 1; i <= 3; i++) {
      const token = fields[i];
      if (fields[0] === "v") {
        const value = Math.fround(Number(token));
        if (!decimal.test(token) || !Number.isFinite(value))
          throw Error("Invalid OBJ vertex.");
        positions[vertex++] = value;
      } else {
        const index = Number(token);
        if (!/^\d+$/.test(token) || index < 1 || index > vertices)
          throw Error("Invalid OBJ face index.");
        indices[face++] = index - 1;
      }
    }
  }
  return { positions, indices };
}
