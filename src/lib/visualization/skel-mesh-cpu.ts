import type { MeshData, MeshKind } from "../../types/skeleton";

/** The mesh projection is affine. Integer screen coordinates denote pixel centres. */
function projectVertices(
  positions: Float32Array,
  screen: Float32Array,
  m: Float32Array,
  width: number,
  height: number,
) {
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i],
      y = positions[i + 1],
      z = positions[i + 2];
    const u = x * m[0] + y * m[4] + z * m[8] + m[12];
    const v = x * m[1] + y * m[5] + z * m[9] + m[13];
    screen[i] = (1 + u) * width * 0.5 - 0.5;
    screen[i + 1] = (1 - v) * height * 0.5 - 0.5;
    screen[i + 2] = x * m[2] + y * m[6] + z * m[10] + m[14];
  }
}

/** Keep the closest triangle ID per pixel. Zero denotes empty space. */
function rasterize(
  indices: Uint32Array,
  screen: Float32Array,
  width: number,
  height: number,
  depth: Float32Array,
  faces: Uint32Array,
) {
  faces.fill(0);
  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i],
      b = 3 * indices[i + 1],
      c = 3 * indices[i + 2];
    const ax = screen[a],
      ay = screen[a + 1],
      az = screen[a + 2];
    const bx = screen[b],
      by = screen[b + 1],
      bz = screen[b + 2];
    const cx = screen[c],
      cy = screen[c + 1],
      cz = screen[c + 2];
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx)));
    const x1 = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy)));
    const y1 = Math.min(height - 1, Math.floor(Math.max(ay, by, cy)));
    if (x0 > x1 || y0 > y1) continue;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (!area || !Number.isFinite(area)) continue;

    // Barycentric coordinates of B and C vary linearly along each scanline.
    const du = (cy - ay) / area,
      dv = (ay - by) / area;
    for (let y = y0; y <= y1; y++) {
      let u = (x0 - ax) * du - ((y - ay) * (cx - ax)) / area;
      let v = (x0 - ax) * dv + ((y - ay) * (bx - ax)) / area;
      let pixel = y * width + x0;
      for (let x = x0; x <= x1; x++, pixel++, u += du, v += dv) {
        if (u < -1e-7 || v < -1e-7 || u + v > 1 + 1e-7) continue;
        const z = az + u * (bz - az) + v * (cz - az);
        if (!(z >= -1 && z <= 1) || (faces[pixel] && z > depth[pixel]))
          continue;
        depth[pixel] = z;
        faces[pixel] = i + 1;
      }
    }
  }
}

/** Adjacent visible faces outline the wireframe, including the silhouette. */
function drawEdges(image: ImageData, faces: Uint32Array, grey: number) {
  const { width, height, data } = image;
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      if (
        (x === 0 || faces[i] === faces[i - 1]) &&
        (y === 0 || faces[i] === faces[i - width])
      )
        continue;
      const offset = i * 4;
      data[offset] = data[offset + 1] = data[offset + 2] = grey;
      data[offset + 3] = 255;
    }
  }
}

export function createCpuMeshRenderer(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw Error("Cannot create a 2D canvas for mesh rendering.");
  const ctx = context;
  const meshes = new Map<MeshKind, MeshData>();
  let screen = new Float32Array(0);
  let depth = new Float32Array(0);
  let faces = new Uint32Array(0);
  let image: ImageData | undefined;
  let lastMatrix: Float32Array | undefined;

  function setMesh(kind: MeshKind, mesh: MeshData) {
    meshes.set(kind, mesh);
    if (screen.length < mesh.positions.length)
      screen = new Float32Array(mesh.positions.length);
    lastMatrix = undefined;
  }

  function remove(kind: MeshKind) {
    meshes.delete(kind);
    lastMatrix = undefined;
  }

  function draw(matrix: Float32Array) {
    const { width, height } = canvas;
    if (!width || !height) return;
    if (image?.width !== width || image.height !== height) {
      image = ctx.createImageData(width, height);
      depth = new Float32Array(width * height);
      faces = new Uint32Array(width * height);
    } else if (lastMatrix && matrix.every((v, i) => v === lastMatrix?.[i])) {
      return;
    }
    image.data.fill(0);
    for (const kind of ["skin", "skeleton"] as const) {
      const mesh = meshes.get(kind);
      if (!mesh) continue;
      projectVertices(mesh.positions, screen, matrix, width, height);
      rasterize(mesh.indices, screen, width, height, depth, faces);
      drawEdges(image, faces, kind === "skin" ? 99 : 173);
    }
    ctx.putImageData(image, 0, 0);
    lastMatrix = matrix.slice();
  }

  function dispose() {
    meshes.clear();
    // Release the backing bitmap when the WebGL canvas takes over.
    canvas.width = 0;
  }

  return { canvas, setMesh, remove, draw, dispose };
}
