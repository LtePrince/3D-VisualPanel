"use client";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { Body, Recording, Settings } from "@/types/results";
import type { SkeletonClouds } from "@/types/skeleton";
import {
  pointInCloudFrame,
  type FloorDisplay,
} from "@/lib/visualization/point-cloud";
import { drawSkeletonClouds } from "@/lib/visualization/skeleton-cloud";
import styles from "./SkeletonScene.module.css";
import {
  project,
  presetView,
  DEFAULT_VIEW,
  GRID_STEP_MM,
  GRID_Y_MM,
  type SceneView,
} from "@/lib/visualization/coordinates";
import { sceneCanvas } from "@/lib/visualization/scene-canvas";

// Extend the drawing surface without letting extra vertical space zoom or recenter the scene.
function projectionHeight(canvas: HTMLCanvasElement): number {
  return (
    parseFloat(getComputedStyle(canvas.parentElement!).minHeight) ||
    canvas.clientHeight
  );
}

export function SkeletonScene({
  recording,
  body,
  clouds,
  floor,
  view: camera,
  onView,
  joint,
  onJoint,
  settings,
  status,
}: {
  recording: Recording;
  body: Body | undefined;
  clouds?: SkeletonClouds;
  floor: FloorDisplay | null;
  view: SceneView;
  onView: Dispatch<SetStateAction<SceneView>>;
  joint: number;
  onJoint: (joint: number) => void;
  settings: Settings;
  status: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    drag = useRef<{
      x: number;
      y: number;
      camera: SceneView;
      pan: boolean;
      moved: boolean;
    } | null>(null);
  const visible = useCallback(
    (i: number) =>
      (body?.confidence[i] ?? settings.minConfidence) >= settings.minConfidence,
    [body, settings.minConfidence],
  );
  // Aim 900 mm above the rig floor so a tilted, elevated camera keeps feet
  // in view. This stays fixed across frames and never moves the joint data.
  const projection = useMemo(
    () =>
      recording.rig && floor
        ? { ...camera, targetY: floor.heightMm - 900 }
        : camera,
    [camera, floor, recording.rig],
  );
  const draw = useCallback(() => {
    const c = canvas.current,
      ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const w = c.clientWidth,
      h = c.clientHeight,
      referenceHeight = projectionHeight(c),
      ratio = window.devicePixelRatio || 1;
    c.width = w * ratio;
    c.height = h * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const at = (p: [number, number, number]) =>
      project(p, projection, w, referenceHeight);
    const { token, line, circle, drawGrid, drawAxes } = sceneCanvas(ctx, at);
    ctx.fillStyle = token("--scene");
    ctx.fillRect(0, 0, w, h);
    if (settings.showGrid) drawGrid(floor?.center, 1.5);
    if (clouds)
      drawSkeletonClouds(ctx, clouds, (point) =>
        at(pointInCloudFrame(point, floor?.frame ?? null)),
      );
    if (body) {
      const points = body.positions.map(at);
      if (settings.showBones)
        for (const [a, b] of recording.edges) {
          if (!visible(a) || !visible(b)) continue;
          const weak = body.confidence[a] === 0 || body.confidence[b] === 0;
          ctx.strokeStyle = weak ? token("--warning") : token("--accent");
          ctx.globalAlpha = weak ? 0.45 : 0.8;
          ctx.lineWidth = 2;
          ctx.setLineDash(weak ? [4, 5] : []);
          line(points[a], points[b]);
        }
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      if (settings.showPoints)
        points.forEach((p, i) => {
          if (!visible(i)) return;
          const weak = body.confidence[i] !== null && body.confidence[i]! <= 1;
          ctx.fillStyle = weak ? token("--warning") : token("--accent");
          ctx.strokeStyle = ctx.fillStyle;
          ctx.lineWidth = 1.5;
          circle(p, i === joint ? 5 : 3, body.confidence[i] !== 0);
        });
      if (visible(joint) && (settings.showPoints || settings.showBones)) {
        ctx.strokeStyle = token("--text");
        ctx.lineWidth = 1;
        circle(points[joint], 9);
      }
    }
    ctx.font = "12px ui-monospace, monospace";
    ctx.lineWidth = 1.4;
    drawAxes([w - 62, h - 48], 200, 4);
  }, [
    body,
    clouds,
    projection,
    floor,
    joint,
    recording.edges,
    settings,
    visible,
  ]);
  useEffect(() => {
    draw();
    const observer = new ResizeObserver(draw);
    if (canvas.current) observer.observe(canvas.current);
    return () => observer.disconnect();
  }, [draw]);
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      onView((v) => ({
        ...v,
        zoom: Math.max(
          0.25,
          Math.min(5, v.zoom * Math.exp(-event.deltaY * 0.001)),
        ),
      }));
    };
    c.addEventListener("wheel", wheel, { passive: false });
    return () => c.removeEventListener("wheel", wheel);
  }, [onView]);
  function snapshot() {
    const link = document.createElement("a");
    link.download = "pdse-skeleton.png";
    link.href = canvas.current!.toDataURL("image/png");
    link.click();
  }
  const anyVisible = body?.positions.some((_, i) => visible(i));
  return (
    <div className={styles.scene}>
      <div className="scene-toolbar">
        <div className="scene-title">
          <span className="status-dot" />
          <span>3D SKELETON</span>
          <span className="chip">{recording.jointNames.length} JOINTS</span>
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
              <option value="top">Top</option>
            </select>
          </label>
          <button
            onClick={() => {
              onView(DEFAULT_VIEW);
            }}
          >
            Reset view
          </button>
          <button onClick={snapshot}>PNG ↓</button>
        </div>
      </div>
      <div className={styles.viewport}>
        <canvas
          ref={canvas}
          role="img"
          aria-label="3D body keypoints. Drag to orbit, Shift-drag to pan, scroll to zoom."
          onPointerDown={(e) => {
            drag.current = {
              x: e.clientX,
              y: e.clientY,
              camera,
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
            if (Math.hypot(dx, dy) > 3) d.moved = true;
            onView(
              d.pan
                ? {
                    ...d.camera,
                    preset: "orbit",
                    panX: d.camera.panX + dx,
                    panY: d.camera.panY + dy,
                  }
                : {
                    ...d.camera,
                    preset: "orbit",
                    yaw: d.camera.yaw + dx * 0.008,
                    pitch: Math.max(
                      -Math.PI / 2,
                      Math.min(Math.PI / 2, d.camera.pitch + dy * 0.008),
                    ),
                  },
            );
          }}
          onPointerUp={(e) => {
            if (
              drag.current &&
              !drag.current.moved &&
              body &&
              settings.showPoints
            ) {
              const rect = e.currentTarget.getBoundingClientRect();
              let best = -1,
                distance = 14;
              body.positions.forEach((p, i) => {
                if (!visible(i)) return;
                const [x, y] = project(
                    p,
                    projection,
                    rect.width,
                    projectionHeight(e.currentTarget),
                  ),
                  diff = Math.hypot(
                    x - (e.clientX - rect.left),
                    y - (e.clientY - rect.top),
                  );
                if (diff < distance) {
                  best = i;
                  distance = diff;
                }
              });
              if (best >= 0) onJoint(best);
            }
            drag.current = null;
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
        />
        <div className="scene-corner mono">
          {recording.kind === "photo" && "STATIC PHOTO · "}
          {floor ? "CALIBRATED FLOOR" : "DEPTH CAMERA"}{" "}
          <span>· mm · {recording.coordinates.scale.toUpperCase()}</span>
        </div>
        {!clouds &&
          (!body ||
            !anyVisible ||
            (!settings.showBones && !settings.showPoints)) && (
            <div className="scene-empty">
              <span className="empty-cross">＋</span>
              <strong>
                {!body
                  ? status === "missing_depth"
                    ? "Depth capture unavailable"
                    : "No body detected"
                  : "Keypoints hidden"}
              </strong>
              <span>
                {!body
                  ? "No skeleton for this frame."
                  : "Adjust display settings to reveal points."}
              </span>
            </div>
          )}
        <div className="scene-hint">
          Drag to orbit <span>·</span> Shift + drag to pan <span>·</span> Scroll
          to zoom
        </div>
      </div>
      <div className="scene-legend">
        <span>
          <i className="legend-dot" /> Keypoint
        </span>
        <span>
          <i className="legend-dot warning" /> Low / no confidence
        </span>
        <span className="muted" data-testid="skeleton-coordinate-frame">
          {floor
            ? `+Y = -n (down) · Floor Y = ${floor.heightMm.toFixed(1)} mm · Grid: ${GRID_STEP_MM} mm`
            : `Grid: ${GRID_STEP_MM} mm · camera Y = ${GRID_Y_MM} mm`}
        </span>
      </div>
    </div>
  );
}
