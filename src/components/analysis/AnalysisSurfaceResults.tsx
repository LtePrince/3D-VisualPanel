"use client";

import { useState } from "react";
import {
  PointCloudScene,
  type CloudPolyline,
} from "@/components/calibration/PointCloudScene";
import { useSettings } from "@/contexts/SettingsContext";
import { useAnalysisArtifact } from "@/hooks/usePhotoAnalysis";
import { apiUrl } from "@/lib/api/client";
import type {
  ContoursPreview,
  HeightContours,
  SpinalReference,
} from "@/types/analysis";
import styles from "./analysis.module.css";

type PlotLine = { points: [number, number][]; color: string };
const HEIGHT_COLOR = "#edbf73";
const DEPTH_COLOR = "#b1bce4";

function ArtifactLink({
  path,
  artifact,
  children,
}: {
  path: string;
  artifact: string;
  children: string;
}) {
  const { settings } = useSettings();
  return (
    <a
      className="text-link"
      href={apiUrl(settings, "/analyses/file", { path, artifact })}
      download
    >
      {children}
    </a>
  );
}

function Waiting({ error, retry }: { error: string; retry: () => void }) {
  return error ? (
    <div role="alert">
      <p className="error-text">{error}</p>
      <button onClick={retry}>Retry loading</button>
    </div>
  ) : (
    <p className="hint" role="status">
      Loading result…
    </p>
  );
}

function SurfacePlot({
  title,
  lines,
  dots = [],
  xLabel,
  yLabel,
  metricAspect = false,
}: {
  title: string;
  lines: PlotLine[];
  dots?: [number, number][];
  xLabel: string;
  yLabel: string;
  metricAspect?: boolean;
}) {
  const points = [...lines.flatMap((line) => line.points), ...dots];
  if (!points.length)
    return (
      <div className={styles.plotEmpty}>
        <p className="hint">{title}: no supported data.</p>
      </div>
    );
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  let xmin = xs.reduce((a, b) => Math.min(a, b)) - 5,
    xmax = xs.reduce((a, b) => Math.max(a, b)) + 5;
  let ymin = ys.reduce((a, b) => Math.min(a, b)) - 5,
    ymax = ys.reduce((a, b) => Math.max(a, b)) + 5;
  if (metricAspect) {
    const centerX = (xmin + xmax) / 2,
      centerY = (ymin + ymax) / 2;
    const span = Math.max(xmax - xmin, 2 * (ymax - ymin));
    xmin = centerX - span / 2;
    xmax = centerX + span / 2;
    ymin = centerY - span / 4;
    ymax = centerY + span / 4;
  }
  const at = ([x, y]: [number, number]) => [
    55 + ((x - xmin) / (xmax - xmin)) * 440,
    245 - ((y - ymin) / (ymax - ymin)) * 220,
  ];
  return (
    <figure className={styles.surfacePlot}>
      <svg viewBox="0 0 520 290" role="img" aria-label={title}>
        {[0, 0.5, 1].map((fraction) => {
          const x = 55 + fraction * 440,
            y = 245 - fraction * 220;
          return (
            <g key={fraction}>
              <path
                d={`M${x},25 V245 M55,${y} H495`}
                stroke="#26313a"
                fill="none"
              />
              <text x={x} y={263} textAnchor="middle">
                {(xmin + fraction * (xmax - xmin)).toFixed(0)}
              </text>
              <text x={48} y={y + 4} textAnchor="end">
                {(ymin + fraction * (ymax - ymin)).toFixed(0)}
              </text>
            </g>
          );
        })}
        {dots.map((point, index) => {
          const [cx, cy] = at(point);
          return (
            <circle
              key={index}
              cx={cx}
              cy={cy}
              r={2}
              fill="#94a4b2"
              opacity={0.5}
            />
          );
        })}
        {lines.map((line, index) => (
          <polyline
            key={index}
            points={line.points.map((point) => at(point).join(",")).join(" ")}
            fill="none"
            stroke={line.color}
            strokeWidth={2}
          />
        ))}
        <text x={275} y={285} textAnchor="middle">
          {xLabel}
        </text>
        <text x={14} y={135} textAnchor="middle" transform="rotate(-90 14 135)">
          {yLabel}
        </text>
      </svg>
      <figcaption className="hint">{title}</figcaption>
    </figure>
  );
}

export function AnalysisContoursResult({ path }: { path: string }) {
  const preview = useAnalysisArtifact<ContoursPreview>(
    path,
    "contours-preview.json",
  );
  const sections = useAnalysisArtifact<HeightContours>(
    path,
    "height-contours.json",
  );
  const [showHeight, setShowHeight] = useState(true);
  const [showDepth, setShowDepth] = useState(true);
  const [showFloor, setShowFloor] = useState(true);
  const [height, setHeight] = useState("");
  if (!preview.data || !sections.data)
    return (
      <Waiting
        error={preview.error || sections.error}
        retry={() => {
          preview.retry();
          sections.retry();
        }}
      />
    );
  const data = preview.data;
  const profiles = sections.data.profiles.filter(
    (profile) => profile.segments.length,
  );
  const profile =
    profiles.find((item) => String(item.height_mm) === height) ??
    profiles[Math.floor(profiles.length / 2)];
  const polylines: CloudPolyline[] = [
    ...(showHeight
      ? data.height_lines.map((line) => ({
          points: line.points_camera_mm,
          color: HEIGHT_COLOR,
        }))
      : []),
    ...(showDepth
      ? data.depth_lines.map((line) => ({
          points: line.points_camera_mm,
          color: DEPTH_COLOR,
        }))
      : []),
  ];
  return (
    <section aria-label="Surface contours result">
      <div className={styles.resultToolbar}>
        <label>
          <input
            type="checkbox"
            checked={showHeight}
            onChange={(event) => setShowHeight(event.target.checked)}
          />
          Height sections
        </label>
        <label>
          <input
            type="checkbox"
            checked={showDepth}
            onChange={(event) => setShowDepth(event.target.checked)}
          />
          Depth contours
        </label>
        <label>
          <input
            type="checkbox"
            checked={showFloor}
            onChange={(event) => setShowFloor(event.target.checked)}
          />
          Show floor
        </label>
        <ArtifactLink path={path} artifact="height-contours.json">
          Download height sections
        </ArtifactLink>
        <ArtifactLink path={path} artifact="depth-contours.json">
          Download depth contours
        </ArtifactLink>
      </div>
      <PointCloudScene
        points={data.points_camera_mm}
        polylines={polylines}
        gravity={null}
        plane={data.floor_calibration.result.plane}
        live={false}
        showFloor={showFloor}
        statusLabel="SURFACE CONTOURS"
      />
      <p className="hint">
        Amber: gravity height sections · Violet: torso depth contours ·{" "}
        {data.quality.valid_sections} dense computational sections ·{" "}
        {data.quality.depth_levels} depth levels · mm
      </p>
      {!data.depth_lines.length && (
        <p className="hint">
          No depth isolines at the configured interval. Height sections remain
          available.
        </p>
      )}
      <label className={`field-label ${styles.profileSelector}`}>
        Profile height / mm
        <select
          value={profile ? String(profile.height_mm) : ""}
          onChange={(event) => setHeight(event.target.value)}
        >
          {profiles.map((item) => (
            <option key={item.height_mm} value={String(item.height_mm)}>
              {item.height_mm.toFixed(0)}
            </option>
          ))}
        </select>
      </label>
      <div className={styles.surfacePlots}>
        <SurfacePlot
          title="Horizontal depth profile"
          xLabel="Lateral s / mm"
          yLabel="Torso depth D / mm"
          lines={
            profile?.segments.map((segment) => ({
              points: segment.samples_sd_mm,
              color: HEIGHT_COLOR,
            })) ?? []
          }
        />
        <SurfacePlot
          title="Depth contours in torso coordinates"
          metricAspect
          xLabel="Lateral s / mm"
          yLabel="Height above floor / mm"
          lines={data.depth_lines.map((line) => ({
            points: line.points_shd_mm.map((p) => [p[0], p[1]]),
            color: DEPTH_COLOR,
          }))}
        />
      </div>
      <p className="hint">
        Depth uses one fixed torso axis. Dense horizontal profiles feed the
        spinal surface estimate; preview lines are sampled independently.
        Missing surface regions remain open.
      </p>
    </section>
  );
}

export function AnalysisReferenceResult({ path }: { path: string }) {
  const reference = useAnalysisArtifact<SpinalReference>(
    path,
    "reference-line.json",
  );
  const preview = useAnalysisArtifact<ContoursPreview>(
    path,
    "contours-preview.json",
  );
  const [showCandidates, setShowCandidates] = useState(false);
  const [showFloor, setShowFloor] = useState(true);
  if (!reference.data || !preview.data)
    return (
      <Waiting
        error={reference.error || preview.error}
        retry={() => {
          reference.retry();
          preview.retry();
        }}
      />
    );
  const data = reference.data,
    context = preview.data;
  const candidates = data.candidate_rows.flatMap((row) => row.candidates);
  const points = showCandidates
    ? [...context.points_camera_mm, ...candidates.map((p) => p.point_camera_mm)]
    : context.points_camera_mm;
  const polylines = data.segments.map((segment) => ({
    points: segment.map((p) => p.point_camera_mm),
    color: HEIGHT_COLOR,
    width: 3,
  }));
  return (
    <section aria-label="Spinal surface line result">
      <div className={styles.resultToolbar}>
        <span className={`chip ${data.accepted ? "" : "error-text"}`}>
          {data.accepted ? "ESTIMATED" : "INSUFFICIENT EVIDENCE"}
        </span>
        <label>
          <input
            type="checkbox"
            checked={showCandidates}
            onChange={(event) => setShowCandidates(event.target.checked)}
          />
          Show candidates
        </label>
        <label>
          <input
            type="checkbox"
            checked={showFloor}
            onChange={(event) => setShowFloor(event.target.checked)}
          />
          Show floor
        </label>
        <ArtifactLink path={path} artifact="reference-line.json">
          Download spinal surface line
        </ArtifactLink>
      </div>
      {data.rejection_reasons.map((reason) => (
        <p className="error-text" key={reason}>
          {reason}
        </p>
      ))}
      <PointCloudScene
        points={points}
        highlighted={
          showCandidates
            ? points.map((_, index) => index >= context.points_camera_mm.length)
            : undefined
        }
        polylines={polylines}
        gravity={null}
        plane={context.floor_calibration.result.plane}
        live={false}
        showFloor={showFloor}
        statusLabel="SPINAL SURFACE LINE"
      />
      <SurfacePlot
        title="Spinal surface path"
        metricAspect
        xLabel="Lateral s / mm"
        yLabel="Height above floor / mm"
        lines={data.segments.map((segment) => ({
          points: segment.map((p) => [p.point_shd_mm[0], p.point_shd_mm[1]]),
          color: HEIGHT_COLOR,
        }))}
        dots={
          showCandidates
            ? candidates.map((p) => [p.lateral_mm, p.height_mm])
            : []
        }
      />
      <dl className={styles.coefficients}>
        <dt>Supported height span</dt>
        <dd>{data.quality.supported_span_mm.toFixed(1)} mm</dd>
        <dt>Vertical coverage</dt>
        <dd>{(100 * data.quality.coverage).toFixed(1)}%</dd>
        <dt>Observed / interpolated rows</dt>
        <dd>
          {data.quality.observed_rows} / {data.quality.interpolated_rows}
        </dd>
        <dt>Surface segments</dt>
        <dd>{data.segments.length}</dd>
      </dl>
      <p className="hint">
        Amber: estimated spinal surface line · Gaps remain separate · Candidates
        use multi-scale depth curvature and continuity; skeletal joints supply a
        weak search prior.
      </p>
      <p className="hint">{data.limitations}</p>
    </section>
  );
}
