"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from "react";
import { readSkeletonMesh } from "@/lib/api/skeleton";
import {
  DEFAULT_VIEW,
  GRID_STEP_MM,
  GRID_Y_MM,
  presetView,
  project,
  type SceneView,
} from "@/lib/visualization/coordinates";
import { sceneCanvas } from "@/lib/visualization/scene-canvas";
import {
  pointInCloudFrame,
  type FloorDisplay,
} from "@/lib/visualization/point-cloud";
import { createMeshRenderer } from "@/lib/visualization/skel-mesh";
import {
  fitViewPreset,
  meshProjection,
  pickJoint,
  type ProjectedJoint,
} from "@/lib/visualization/skeleton-fit";
import type { Point3, Settings } from "@/types/results";
import type {
  JointSelection,
  MeshData,
  SkeletonFit,
  SkeletonLayers,
} from "@/types/skeleton";
import styles from "./SkeletonFitScene.module.css";

type MeshRenderer = ReturnType<typeof createMeshRenderer>;
type Props = {
  fit: SkeletonFit;
  runId: string;
  settings: Settings;
  layers: SkeletonLayers;
  floor: FloorDisplay | null;
  view: SceneView;
  onView: (view: SceneView) => void;
  joint: JointSelection;
  onJoint: (joint: JointSelection) => void;
};

function useMeshLayer(
  renderer: MeshRenderer | null,
  settings: Settings,
  runId: string,
  kind: "skeleton" | "skin",
  enabled: boolean,
) {
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (!enabled || !renderer) return;
    const controller = new AbortController();
    const { signal } = controller;
    let worker: Worker | undefined;
    function failed(error: unknown) {
      worker?.terminate();
      if (!signal.aborted)
        setStatus(error instanceof Error ? error.message : "Cannot read mesh.");
    }
    readSkeletonMesh(settings, runId, kind, signal)
      .then((bytes) => {
        if (signal.aborted) return;
        worker = new Worker(
          new URL("../../../lib/results/skel-obj.worker.ts", import.meta.url),
          { type: "module" },
        );
        worker.onerror = (e) =>
          failed(Error(e.message || "Cannot start mesh decoder."));
        worker.onmessage = ({
          data,
        }: MessageEvent<MeshData | { error: string }>) => {
          worker?.terminate();
          if (signal.aborted) return;
          try {
            if ("error" in data) throw Error(data.error);
            renderer.setMesh(kind, data);
            setStatus("ready");
          } catch (error) {
            failed(error);
          }
        };
        worker.postMessage(bytes, [bytes]);
      })
      .catch(failed);
    return () => {
      controller.abort();
      worker?.terminate();
      renderer.remove(kind);
      setStatus("");
    };
  }, [enabled, kind, renderer, runId, settings]);
  return status;
}

type Pixel = [number, number];

function drawOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  projectionHeight: number,
  {
    fit,
    view,
    floor,
    layers,
    joint,
    settings,
  }: Pick<Props, "fit" | "view" | "floor" | "layers" | "joint" | "settings">,
) {
  const { observation, skeleton, quality } = fit;
  const at = (p: Point3) => project(p, view, width, projectionHeight);
  const { token, line, circle, drawGrid, drawAxes } = sceneCanvas(ctx, at);
  const accent = token("--accent"),
    warning = token("--warning"),
    text = token("--text");
  const skelColor = token("--skel-joint");
  const cameraPoint = (p: Point3) =>
    at(pointInCloudFrame(p, floor?.frame ?? null));
  const measured = observation.joint_positions.map(cameraPoint);
  const fitted = skeleton.joint_positions_mm.map(cameraPoint);
  const visible = (i: number) =>
    observation.joint_confidences[i] >= settings.minConfidence;
  const weak = (i: number) =>
    !observation.joint_validity[i] || observation.joint_confidences[i] <= 1;
  const points: ProjectedJoint[] = [];

  ctx.clearRect(0, 0, width, height);
  if (layers.grid) drawGrid(floor?.center);

  ctx.lineWidth = 1.6;
  if (layers.observation && layers.connections) {
    for (const [from, to] of observation.bone_list ?? []) {
      const a = observation.joint_names.indexOf(from),
        b = observation.joint_names.indexOf(to);
      if (!visible(a) || !visible(b)) continue;
      const low = weak(a) || weak(b);
      ctx.strokeStyle = low ? warning : accent;
      ctx.setLineDash(low ? [3, 4] : []);
      line(measured[a], measured[b]);
    }
    ctx.setLineDash([]);
  }
  if (layers.joints && layers.connections) {
    ctx.strokeStyle = skelColor;
    skeleton.parents.forEach((parent, i) => {
      if (parent >= 0) line(fitted[parent], fitted[i]);
    });
  }
  const residual = quality.joint_residuals.find((row) =>
    joint.layer === "skel"
      ? row.target_name === joint.name
      : row.source_name === joint.name,
  );
  if (layers.residuals) {
    ctx.strokeStyle = token("--error");
    for (const row of quality.joint_residuals) {
      ctx.lineWidth = row === residual ? 3 : 1.5;
      line(cameraPoint(row.observed_mm), cameraPoint(row.fitted_mm));
    }
  }
  ctx.lineWidth = 1.5;
  if (layers.observation) {
    measured.forEach(([x, y], i) => {
      if (!visible(i)) return;
      points.push({
        x,
        y,
        layer: "observation",
        name: observation.joint_names[i],
      });
      ctx.fillStyle = ctx.strokeStyle = weak(i) ? warning : accent;
      circle(measured[i], 3.5, !weak(i));
    });
  }
  if (layers.joints) {
    ctx.strokeStyle = skelColor;
    fitted.forEach(([x, y], i) => {
      points.push({ x, y, layer: "skel", name: skeleton.joint_names[i] });
      ctx.strokeRect(x - 4, y - 4, 8, 8);
    });
  }
  const selected = points.find(
    (p) => p.layer === joint.layer && p.name === joint.name,
  );
  if (selected) {
    const { x, y } = selected;
    ctx.strokeStyle = text;
    circle([x, y], 9);
    if (residual && layers.observation && layers.joints) {
      const other = cameraPoint(
        joint.layer === "skel" ? residual.observed_mm : residual.fitted_mm,
      );
      ctx.strokeStyle = joint.layer === "skel" ? accent : skelColor;
      circle(other, 6);
    }
    const label =
      joint.name +
      (residual ? ` · ${residual.error_after_mm.toFixed(2)} mm` : "");
    ctx.font = "11px ui-monospace, monospace";
    const size = ctx.measureText(label).width + 12;
    const left = x + size + 14 < width ? x + 12 : x - size - 12;
    const top = y < 45 ? y + 12 : y - 30;
    ctx.fillStyle = token("--raised");
    ctx.fillRect(left, top, size, 20);
    ctx.fillStyle = text;
    ctx.fillText(label, left + 6, top + 14);
  }
  ctx.font = "11px ui-monospace, monospace";
  drawAxes([width - 54, height - 48], 150, 3);
  return points;
}

export function SkeletonFitScene({
  fit,
  runId,
  settings,
  layers,
  floor,
  view: camera,
  onView,
  joint,
  onJoint,
}: Props) {
  // Keep the shared camera in its original frame as the active fit changes.
  const view = useMemo(() => {
    if (camera.preset === "orbit") return camera;
    const heading = fitViewPreset(
      camera.preset,
      fit.skeleton,
      floor?.frame ?? null,
    );
    return { ...camera, yaw: heading.yaw };
  }, [camera, fit.skeleton, floor]);
  const overlay = useRef<HTMLCanvasElement>(null);
  const points = useRef<ProjectedJoint[]>([]);
  const drag = useRef<{
    x: number;
    y: number;
    start: SceneView;
    pan: boolean;
    moved: boolean;
  } | null>(null);
  const previous = useRef<Pixel | null>(null);
  const [graphics, setGraphics] = useState<MeshRenderer | string | null>(null);
  const renderer = typeof graphics === "string" ? null : graphics;
  const wireframe = useCallback((canvas: HTMLCanvasElement | null) => {
    if (!canvas) return;
    let current: MeshRenderer | undefined;
    const init = () => {
      try {
        current = createMeshRenderer(canvas);
        setGraphics(current);
      } catch (error) {
        setGraphics(
          error instanceof Error ? error.message : "Cannot display meshes.",
        );
      }
    };
    const lost = (event: Event) => {
      event.preventDefault();
      setGraphics("WebGL context lost. Waiting for recovery.");
    };
    init();
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", init);
    return () => {
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", init);
      current?.dispose();
      setGraphics(null);
    };
  }, []);
  const boneStatus = useMeshLayer(
    renderer,
    settings,
    runId,
    "skeleton",
    layers.skeletonMesh,
  );
  const skinStatus = useMeshLayer(
    renderer,
    settings,
    runId,
    "skin",
    layers.skinMesh,
  );
  const draw = useCallback(() => {
    const canvas = overlay.current,
      ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const dpr = window.devicePixelRatio || 1;
    // The photo viewport extends below the shared projection. Use the same
    // reference height as the ordinary viewer, including for mesh vertices.
    const projectionHeight =
      parseFloat(getComputedStyle(canvas.parentElement!).minHeight) || height;
    // Supersample subpixel wire edges to keep dense OBJ triangles legible.
    const meshScale = Math.max(
      dpr,
      Math.min(2.5, Math.sqrt(3200000 / (width * height))),
    );
    for (const c of [canvas, renderer?.canvas]) {
      if (!c) continue;
      const scale = c === canvas ? dpr : meshScale;
      const w = Math.round(width * scale),
        h = Math.round(height * scale);
      if (c.width !== w) c.width = w;
      if (c.height !== h) c.height = h;
    }
    renderer?.draw(
      meshProjection(
        view,
        floor?.frame ?? null,
        width,
        height,
        projectionHeight,
      ),
    );
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    points.current = drawOverlay(ctx, width, height, projectionHeight, {
      fit,
      view,
      floor,
      layers,
      joint,
      settings,
    });
  }, [renderer, fit, view, floor, layers, joint, settings]);
  const resize = useEffectEvent(draw);
  useEffect(() => {
    const id = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(id);
  }, [draw, boneStatus, skinStatus]);
  const zoom = useEffectEvent((delta: number) => {
    onView({
      ...camera,
      zoom: Math.max(0.25, Math.min(5, camera.zoom * Math.exp(-delta * 0.001))),
    });
  });
  useEffect(() => {
    const canvas = overlay.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => resize());
    observer.observe(canvas);
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      zoom(event.deltaY);
    };
    canvas.addEventListener("wheel", wheel, { passive: false });
    return () => {
      observer.disconnect();
      canvas.removeEventListener("wheel", wheel);
    };
  }, []);

  function snapshot() {
    // Copy WebGL immediately after rendering. Its back buffer is transient.
    draw();
    const canvas = overlay.current!;
    const image = document.createElement("canvas");
    image.width = canvas.width;
    image.height = canvas.height;
    const ctx = image.getContext("2d")!;
    ctx.fillStyle = getComputedStyle(canvas).getPropertyValue("--scene");
    ctx.fillRect(0, 0, image.width, image.height);
    if (renderer)
      ctx.drawImage(renderer.canvas, 0, 0, image.width, image.height);
    ctx.drawImage(canvas, 0, 0);
    const link = document.createElement("a");
    link.download = "pdse-skeleton-fit.png";
    link.href = image.toDataURL("image/png");
    link.click();
  }
  const meshes = layers.skeletonMesh || layers.skinMesh;
  return (
    <div className={styles.scene}>
      <div className="scene-toolbar">
        <div className="scene-title">
          <span className="status-dot" />
          <span>3D SKELETON</span>
          <span className="chip">K4ABT 32</span>
          <span className="chip">SKEL 24</span>
        </div>
        <div className="scene-actions">
          <label>
            <span className="sr-only">Camera view</span>
            <select
              value={camera.preset}
              onChange={(e) =>
                onView(presetView(e.target.value as SceneView["preset"]))
              }
            >
              <option value="orbit">Orbit</option>
              <option value="front">Front</option>
              <option value="side">Side</option>
              <option value="back">Back</option>
              <option value="top">Top</option>
            </select>
          </label>
          <button onClick={() => onView(DEFAULT_VIEW)}>Reset view</button>
          <button onClick={snapshot}>PNG ↓</button>
        </div>
      </div>
      <div className={styles.viewport}>
        {meshes && (
          <canvas
            ref={wireframe}
            data-testid="skeleton-mesh-canvas"
            aria-hidden="true"
          />
        )}
        <canvas
          ref={overlay}
          role="img"
          data-testid="skeleton-fit-canvas"
          aria-label="3D K4ABT and SKEL fit. Click to select a joint. Drag to orbit, Shift-drag to pan, scroll to zoom."
          onPointerDown={(e) => {
            drag.current = {
              x: e.clientX,
              y: e.clientY,
              start: view,
              pan: e.shiftKey,
              moved: false,
            };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            const dx = e.clientX - d.x,
              dy = e.clientY - d.y;
            if (!d.moved && Math.hypot(dx, dy) <= 3) return;
            d.moved = true;
            previous.current = null;
            onView(
              d.pan
                ? {
                    ...d.start,
                    preset: "orbit",
                    panX: d.start.panX + dx,
                    panY: d.start.panY + dy,
                  }
                : {
                    ...d.start,
                    preset: "orbit",
                    yaw: d.start.yaw + dx * 0.008,
                    pitch: Math.max(
                      -Math.PI / 2,
                      Math.min(Math.PI / 2, d.start.pitch + dy * 0.008),
                    ),
                  },
            );
          }}
          onPointerUp={(e) => {
            if (drag.current && !drag.current.moved) {
              const rect = e.currentTarget.getBoundingClientRect();
              const x = e.clientX - rect.left,
                y = e.clientY - rect.top;
              const last = previous.current;
              const repeat = last && Math.hypot(x - last[0], y - last[1]) < 3;
              const next = pickJoint(
                points.current,
                x,
                y,
                repeat ? joint : undefined,
              );
              if (next) onJoint(next);
              previous.current = next ? [x, y] : null;
            }
            drag.current = null;
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
        />
        <div className="scene-corner mono">
          {fit.input.input_type === "rgbd_photo"
            ? "STATIC PHOTO"
            : "VIDEO · PAUSED"}{" "}
          · FRAME ID {fit.input.frame_id} · BODY {fit.input.body_id} ·{" "}
          {floor ? "CALIBRATED FLOOR" : "DEPTH CAMERA"} · mm
        </div>
        <div className={styles.messages}>
          {typeof graphics === "string" ? (
            <p role="alert">{graphics}</p>
          ) : (
            [
              ["Skeleton", layers.skeletonMesh, boneStatus],
              ["Skin", layers.skinMesh, skinStatus],
            ].map(
              ([name, enabled, status]) =>
                enabled &&
                status !== "ready" && (
                  <p key={String(name)} role={status ? "alert" : "status"}>
                    {status
                      ? `${name} mesh: ${status}`
                      : `Loading ${String(name).toLowerCase()} mesh…`}
                  </p>
                ),
            )
          )}
        </div>
        {!layers.observation &&
          !layers.joints &&
          !meshes &&
          !layers.residuals && (
            <div className="scene-empty">All skeleton layers hidden</div>
          )}
        <div className="scene-hint">
          Drag to orbit · Shift + drag to pan · Scroll to zoom
        </div>
      </div>
      <div className={`scene-legend ${styles.legend}`}>
        {layers.observation && (
          <span>
            <i className="legend-dot" /> K4ABT
          </span>
        )}
        {layers.joints && (
          <span>
            <i className={styles.square} /> SKEL
          </span>
        )}
        {layers.observation && (
          <span>
            <i className="legend-dot warning" /> Low / invalid
          </span>
        )}
        {layers.skeletonMesh && (
          <span>
            <i className={styles.boneWire} /> Skeleton
          </span>
        )}
        {layers.skinMesh && (
          <span>
            <i className={styles.skinWire} /> Skin
          </span>
        )}
        {layers.residuals && (
          <span>
            <i className={styles.residual} /> Residuals
          </span>
        )}
        {layers.grid && (
          <span className="muted" data-testid="skeleton-coordinate-frame">
            {floor
              ? `+Y = -n · Floor Y = ${floor.heightMm.toFixed(1)} mm`
              : `Camera Y = ${GRID_Y_MM} mm`}{" "}
            · Grid: {GRID_STEP_MM} mm
          </span>
        )}
      </div>
    </div>
  );
}
