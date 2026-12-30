import type { MeshData, MeshKind } from "../../types/skeleton";
import { createCpuMeshRenderer } from "./skel-mesh-cpu";

export type MeshMode = "webgl2" | "cpu";
type Buffers = {
  vertices: WebGLBuffer;
  triangles: WebGLBuffer;
  edges: WebGLBuffer;
  count: number;
};

function wireProgram(gl: WebGL2RenderingContext) {
  const program = gl.createProgram();
  if (!program) throw Error("Cannot create the mesh program.");
  function attach(type: number, source: string) {
    const shader = gl.createShader(type);
    if (!shader) throw Error("Cannot create the mesh shader.");
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program!, shader);
    gl.deleteShader(shader);
  }
  try {
    attach(
      gl.VERTEX_SHADER,
      `#version 300 es
      layout(location = 0) in vec3 position;
      uniform mat4 projection;
      void main() { gl_Position = projection * vec4(position, 1.0); }`,
    );
    attach(
      gl.FRAGMENT_SHADER,
      `#version 300 es
      precision mediump float;
      uniform float grey;
      out vec4 color;
      void main() { color = vec4(vec3(grey), 1.0); }`,
    );
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw Error(
        gl.getProgramInfoLog(program) || "Cannot link the mesh program.",
      );
    return program;
  } catch (error) {
    gl.deleteProgram(program);
    throw error;
  }
}

function triangleEdges(indices: Uint32Array) {
  const edges = new Uint32Array(2 * indices.length);
  for (let i = 0; i < indices.length; i += 3) {
    const j = i * 2;
    edges[j] = edges[j + 5] = indices[i];
    edges[j + 1] = edges[j + 2] = indices[i + 1];
    edges[j + 3] = edges[j + 4] = indices[i + 2];
  }
  return edges;
}

/** One WebGL context for both wireframes. Positions stay in raw camera millimetres. */
function createWebGLRenderer(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("webgl2", { antialias: true, depth: true });
  if (!context || context.isContextLost())
    throw Error("WebGL 2 is unavailable.");
  const gl = context;
  const program = wireProgram(gl);
  const projection = gl.getUniformLocation(program, "projection");
  const grey = gl.getUniformLocation(program, "grey");
  const meshes = new Map<MeshKind, Buffers>();

  function remove(kind: MeshKind) {
    const buffers = meshes.get(kind);
    if (!buffers) return;
    gl.deleteBuffer(buffers.vertices);
    gl.deleteBuffer(buffers.triangles);
    gl.deleteBuffer(buffers.edges);
    meshes.delete(kind);
  }

  function setMesh(kind: MeshKind, mesh: MeshData) {
    remove(kind);
    const vertices = gl.createBuffer(),
      triangles = gl.createBuffer(),
      edges = gl.createBuffer();
    if (!vertices || !triangles || !edges) {
      gl.deleteBuffer(vertices);
      gl.deleteBuffer(triangles);
      gl.deleteBuffer(edges);
      throw Error("Cannot allocate mesh buffers.");
    }
    meshes.set(kind, {
      vertices,
      triangles,
      edges,
      count: mesh.indices.length,
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, triangles);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, edges);
    gl.bufferData(
      gl.ELEMENT_ARRAY_BUFFER,
      triangleEdges(mesh.indices),
      gl.STATIC_DRAW,
    );
    if (gl.getError() !== gl.NO_ERROR) {
      remove(kind);
      throw Error("Cannot upload the mesh to WebGL.");
    }
  }

  function draw(matrix: Float32Array) {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(program);
    gl.uniformMatrix4fv(projection, false, matrix);
    gl.enableVertexAttribArray(0);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    for (const kind of ["skin", "skeleton"] as const) {
      const mesh = meshes.get(kind);
      if (!mesh) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vertices);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      // Hide rear edges within this mesh only. Triangles never write colour.
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.colorMask(false, false, false, false);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1, 1);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.triangles);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.colorMask(true, true, true, true);
      gl.uniform1f(grey, kind === "skin" ? 0.39 : 0.68);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.edges);
      gl.drawElements(gl.LINES, 2 * mesh.count, gl.UNSIGNED_INT, 0);
    }
  }

  function dispose() {
    remove("skin");
    remove("skeleton");
    gl.deleteProgram(program);
  }
  return { canvas, setMesh, remove, draw, dispose };
}

/** Keep decoded meshes alive across backend changes, including context recovery. */
export function createMeshRenderer(
  gpu: HTMLCanvasElement,
  cpu: HTMLCanvasElement,
  onMode: (mode: MeshMode) => void,
) {
  const meshes = new Map<MeshKind, MeshData>();
  type Backend = ReturnType<typeof createWebGLRenderer>;
  let active: Backend;

  function activate(next: Backend) {
    try {
      for (const [kind, mesh] of meshes) next.setMesh(kind, mesh);
    } catch (error) {
      next.dispose();
      throw error;
    }
    active?.dispose();
    active = next;
    onMode(active.canvas === gpu ? "webgl2" : "cpu");
  }

  function fallback() {
    if (active?.canvas !== cpu) activate(createCpuMeshRenderer(cpu));
  }

  function tryWebGL() {
    try {
      activate(createWebGLRenderer(gpu));
    } catch {
      fallback();
    }
  }

  function lost(event: Event) {
    event.preventDefault();
    fallback();
  }

  tryWebGL();
  gpu.addEventListener("webglcontextlost", lost);
  gpu.addEventListener("webglcontextrestored", tryWebGL);
  return {
    get canvas() {
      return active.canvas;
    },
    setMesh(kind: MeshKind, mesh: MeshData) {
      meshes.set(kind, mesh);
      try {
        active.setMesh(kind, mesh);
      } catch (error) {
        if (active.canvas === cpu) throw error;
        fallback();
      }
    },
    remove(kind: MeshKind) {
      meshes.delete(kind);
      active.remove(kind);
    },
    draw(matrix: Float32Array) {
      active.draw(matrix);
    },
    dispose() {
      gpu.removeEventListener("webglcontextlost", lost);
      gpu.removeEventListener("webglcontextrestored", tryWebGL);
      meshes.clear();
      active.dispose();
    },
  };
}
