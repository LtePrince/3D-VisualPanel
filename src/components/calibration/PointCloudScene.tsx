"use client";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Point3 } from "@/types/results";
import type { FloorPlane } from "@/types/calibration";
import { presetView, type SceneView } from "@/lib/visualization/coordinates";
import {
  DEFAULT_CLOUD_VIEW,
  CAMERA_CLOUD_FRAME,
  fitPointCloudView,
  normalAlignedFrame,
  planeGrid,
  projectPointCloud,
} from "@/lib/visualization/point-cloud";
import styles from "./calibration.module.css";

export type CloudPolyline = { points: Point3[]; color: string; width?: number };
const NO_POLYLINES: CloudPolyline[] = [];

export function PointCloudScene({
  points,
  gravity,
  plane,
  up,
  defaultView = DEFAULT_CLOUD_VIEW,
  live,
  highlighted,
  secondaryColor = "#56616c",
  statusLabel,
  heading,
  controls,
  legend,
  emptyMessage,
  showFloor = true,
  polylines = NO_POLYLINES,
}: {
  points: Point3[];
  gravity: Point3 | null;
  plane: FloorPlane | null;
  up?: Point3;
  defaultView?: SceneView;
  live: boolean;
  highlighted?: boolean[];
  secondaryColor?: string;
  statusLabel?: string;
  heading?: ReactNode;
  controls?: ReactNode;
  legend?: ReactNode;
  emptyMessage?: string;
  showFloor?: boolean;
  polylines?: CloudPolyline[];
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const waiting = !points.length && !!emptyMessage;
  const normal = plane?.n ?? up ?? null;
  const frame = useMemo(() => normalAlignedFrame(normal), [normal]);
  const frameKey = [showFloor, normal, plane?.p, plane?.d].join(":");
  const [view, setView] = useState<SceneView>(defaultView);
  const fitted = useRef<string | null>(null);
  const fitView = (next: SceneView) => {
    fitted.current = points.length ? frameKey : null;
    const c = canvas.current;
    setView(
      fitPointCloudView(
        points,
        showFloor ? plane : null,
        next,
        c?.clientWidth ?? 0,
        c?.clientHeight ?? 0,
        frame,
      ),
    );
  };
  useEffect(() => {
    if (fitted.current === frameKey || !points.length) return;
    const scheduled = requestAnimationFrame(() => {
      if (fitted.current === frameKey || !canvas.current) return;
      fitted.current = frameKey;
      const { clientWidth, clientHeight } = canvas.current;
      setView((current) =>
        fitPointCloudView(
          points,
          showFloor ? plane : null,
          current,
          clientWidth,
          clientHeight,
          frame,
        ),
      );
    });
    return () => cancelAnimationFrame(scheduled);
  }, [points, plane, frame, frameKey, showFloor]);
  const drag = useRef<{
    x: number;
    y: number;
    view: SceneView;
    pan: boolean;
  } | null>(null);
  const draw = useCallback(() => {
    const c = canvas.current,
      ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const w = c.clientWidth,
      h = c.clientHeight,
      ratio = window.devicePixelRatio || 1;
    c.width = w * ratio;
    c.height = h * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = "#0b0e11";
    ctx.fillRect(0, 0, w, h);
    if (waiting) return;
    const at = (p: Point3) => projectPointCloud(p, frame, view, w, h);
    const line = (a: Point3, b: Point3, color: string) => {
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.moveTo(...at(a));
      ctx.lineTo(...at(b));
      ctx.stroke();
    };
    if (plane && showFloor) {
      const point = planeGrid(plane);
      ctx.lineWidth = 1;
      for (let offset = -1500; offset <= 1500; offset += 250) {
        line(point(offset, -1500), point(offset, 1500), "#285a4e");
        line(point(-1500, offset), point(1500, offset), "#285a4e");
      }
    }
    ctx.globalAlpha = polylines.length ? 0.25 : 0.65;
    for (let index = 0; index < points.length; index++) {
      const point = points[index];
      ctx.fillStyle =
        highlighted && !highlighted[index] ? secondaryColor : "#69e0bd";
      const [x, y] = at(point);
      ctx.fillRect(x - 1, y - 1, 2, 2);
    }
    ctx.globalAlpha = 1;
    for (const polyline of polylines) {
      if (polyline.points.length < 2) continue;
      ctx.strokeStyle = polyline.color;
      ctx.lineWidth = polyline.width ?? 1.5;
      ctx.beginPath();
      polyline.points.forEach((point, index) => {
        const [x, y] = at(point);
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
    ctx.lineWidth = 1.5;
    const origin: Point3 = [0, 0, 0];
    const axes = frame ?? CAMERA_CLOUD_FRAME;
    const yTip = axes.y.map((value) => value * 750) as Point3;
    for (const [axis, point, color] of [
      ["X", axes.x.map((value) => value * 300) as Point3, "#69e0bd"],
      [
        frame
          ? plane
            ? "Y / -n (down)"
            : "Y / gravity (down)"
          : "Y / default down",
        yTip,
        "#94a4b2",
      ],
      ["Z", axes.z.map((value) => value * 300) as Point3, "#b1bce4"],
    ] as const) {
      line(origin, [...point], color);
      const [x, y] = at([...point]);
      ctx.fillStyle = color;
      ctx.font = "11px ui-monospace, monospace";
      ctx.fillText(axis, x + 5, y);
    }
    if (gravity) {
      const tip = gravity.map((value) => value * 750) as Point3;
      line(origin, tip, "#edbf73");
      const [x, y] = at(tip);
      const [downX, downY] = at(yTip);
      const labelY =
        Math.abs(x - downX) < 120 && Math.abs(y + 14 - downY) < 18
          ? downY + 24
          : y + 14;
      ctx.fillStyle = "#edbf73";
      ctx.fillText("IMU gravity", x + 5, labelY);
    }
    const [ox, oy] = at(origin);
    ctx.fillStyle = "#e2e9ee";
    ctx.beginPath();
    ctx.arc(ox, oy, 4, 0, 2 * Math.PI);
    ctx.fill();
  }, [
    points,
    gravity,
    plane,
    frame,
    view,
    highlighted,
    secondaryColor,
    showFloor,
    polylines,
    waiting,
  ]);
  useEffect(() => {
    draw();
    const observer = new ResizeObserver(draw);
    if (canvas.current) observer.observe(canvas.current);
    return () => observer.disconnect();
  }, [draw]);
  useEffect(() => {
    const c = canvas.current;
    if (!c || waiting) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      fitted.current = frameKey;
      setView((current) => ({
        ...current,
        zoom: Math.max(
          0.01,
          Math.min(5, current.zoom * Math.exp(-event.deltaY * 0.001)),
        ),
      }));
    };
    c.addEventListener("wheel", wheel, { passive: false });
    return () => c.removeEventListener("wheel", wheel);
  }, [frameKey, waiting]);
  return (
    <section className={styles.scene}>
      <div className="scene-toolbar">
        {heading ?? (
          <div className="scene-title">
            <span className="status-dot" />
            <span>3D POINT CLOUD</span>
            <span className="chip">
              {statusLabel ?? (live ? "LIVE" : "NO LIVE DATA")}
            </span>
          </div>
        )}
        <div className="scene-actions">
          {controls}
          <select
            aria-label="Point cloud view"
            disabled={waiting}
            value={view.preset}
            onChange={(event) =>
              fitView(presetView(event.target.value as SceneView["preset"]))
            }
          >
            <option value="orbit">Orbit</option>
            <option value="front">Front</option>
            <option value="side">Side</option>
            <option value="top">Top</option>
          </select>
          <button disabled={waiting} onClick={() => fitView(defaultView)}>
            Reset view
          </button>
        </div>
      </div>
      <div className={styles.viewport}>
        <canvas
          ref={canvas}
          role="img"
          aria-label={`${statusLabel ?? "Live"} 3D point cloud. Drag to orbit, Shift-drag to pan, scroll to zoom.`}
          onPointerDown={(event) => {
            fitted.current = frameKey;
            drag.current = {
              x: event.clientX,
              y: event.clientY,
              view,
              pan: event.shiftKey,
            };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const start = drag.current;
            if (!start) return;
            const dx = event.clientX - start.x,
              dy = event.clientY - start.y;
            setView(
              start.pan
                ? {
                    ...start.view,
                    preset: "orbit",
                    panX: start.view.panX + dx,
                    panY: start.view.panY + dy,
                  }
                : {
                    ...start.view,
                    preset: "orbit",
                    yaw: start.view.yaw + dx * 0.008,
                    pitch: Math.max(
                      -Math.PI / 2,
                      Math.min(Math.PI / 2, start.view.pitch + dy * 0.008),
                    ),
                  },
            );
          }}
          onPointerUp={() => {
            drag.current = null;
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
        />
        {!points.length && (
          <p className={styles.empty}>
            {emptyMessage ??
              (live
                ? "No valid depth points. Check the scene and depth range."
                : "Start the camera to inspect depth points and IMU gravity.")}
          </p>
        )}
      </div>
      <div className={styles.legend}>
        {legend ?? (
          <span>Drag to orbit · Shift-drag to pan · Scroll to zoom</span>
        )}
        <span data-testid="point-cloud-coordinate-frame">
          {points.length.toLocaleString()} display points · mm ·{" "}
          {polylines.length > 0 && `${polylines.length} polylines · `}
          {!frame
            ? "Camera coordinates"
            : up
              ? `+Y down · ${plane && showFloor ? "Floor grid" : "IMU aligned"}`
              : `N-aligned · +Y = -n (down)${showFloor ? " · Saved floor grid" : ""}`}
        </span>
      </div>
    </section>
  );
}
