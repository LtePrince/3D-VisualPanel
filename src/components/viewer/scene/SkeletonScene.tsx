"use client";
import {
  useCallback,
  useEffect,
  useRef,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { Body, Recording, Settings } from "@/types/results";
import type { FloorDisplay } from "@/lib/visualization/point-cloud";
import styles from "./SkeletonScene.module.css";
import {
  project,
  presetView,
  DEFAULT_VIEW,
  CAMERA_ORIGIN,
  SCENE_TARGET,
  GRID_STEP_MM,
  GRID_Y_MM,
  type SceneView,
} from "@/lib/visualization/coordinates";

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
    const colors = getComputedStyle(c),
      token = (name: string) => colors.getPropertyValue(name).trim();
    ctx.fillStyle = token("--scene");
    ctx.fillRect(0, 0, w, h);
    const at = (p: [number, number, number]) =>
      project(p, camera, w, referenceHeight);
    function line(a: [number, number, number], b: [number, number, number]) {
      ctx!.beginPath();
      ctx!.moveTo(...at(a));
      ctx!.lineTo(...at(b));
      ctx!.stroke();
    }
    if (settings.showGrid) {
      ctx.strokeStyle = token("--grid");
      ctx.lineWidth = 1;
      // Calibrated p anchors the patch; d locates its height below the camera.
      const [cx, cy, cz] = floor?.center ?? [0, GRID_Y_MM, 3000];
      for (let x = -1500; x <= 1500; x += GRID_STEP_MM)
        line([cx + x, cy, cz - 3000], [cx + x, cy, cz + 3000]);
      for (let z = -3000; z <= 3000; z += GRID_STEP_MM)
        line([cx - 1500, cy, cz + z], [cx + 1500, cy, cz + z]);
      const [ox, oy] = at(CAMERA_ORIGIN);
      ctx.strokeStyle = token("--secondary");
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(ox - 5, oy);
      ctx.lineTo(ox + 5, oy);
      ctx.moveTo(ox, oy - 5);
      ctx.lineTo(ox, oy + 5);
      ctx.stroke();
      ctx.fillStyle = token("--secondary");
      ctx.font = "10px ui-monospace, monospace";
      ctx.fillText("CAMERA / 0", ox + 9, oy - 7);
    }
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
          ctx.beginPath();
          ctx.moveTo(...points[a]);
          ctx.lineTo(...points[b]);
          ctx.stroke();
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
          ctx.beginPath();
          ctx.arc(...p, i === joint ? 5 : 3, 0, 2 * Math.PI);
          if (body.confidence[i] === 0) ctx.stroke();
          else ctx.fill();
        });
      if (visible(joint) && (settings.showPoints || settings.showBones)) {
        ctx.strokeStyle = token("--text");
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(...points[joint], 9, 0, 2 * Math.PI);
        ctx.stroke();
      }
    }
    ctx.font = "12px ui-monospace, monospace";
    ctx.lineWidth = 1.4;
    const base: [number, number] = [w - 62, h - 48];
    for (const [name, p, color] of [
      ["X", [1, 0, 0], "--accent"],
      ["Y", [0, 1, 0], "--warning"],
      ["Z", [0, 0, 1], "--secondary"],
    ] as const) {
      const zero = at(SCENE_TARGET),
        end = at(
          SCENE_TARGET.map((v, k) => v + p[k] * 200) as [
            number,
            number,
            number,
          ],
        );
      const x = base[0] + end[0] - zero[0],
        y = base[1] + end[1] - zero[1];
      ctx.strokeStyle = token(color);
      ctx.fillStyle = token(color);
      ctx.beginPath();
      ctx.moveTo(...base);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.fillText(name, x + 4, y - 4);
    }
  }, [body, camera, floor, joint, recording.edges, settings, visible]);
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
                    camera,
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
        {(!body ||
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
