"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { PointCloudScene } from "@/components/calibration/PointCloudScene";
import { useSettings } from "@/contexts/SettingsContext";
import { useAnalysisArtifact } from "@/hooks/usePhotoAnalysis";
import { apiUrl } from "@/lib/api/client";
import type { CloudPreview, MaskPreview } from "@/types/analysis";
import styles from "./analysis.module.css";

function LoadState({ error, retry }: { error: string; retry: () => void }) {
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

function MaskCanvas({ data }: { data: MaskPreview }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    const labels = atob(data.labels_base64);
    const image = context.createImageData(data.width, data.height);
    for (let index = 0; index < labels.length; index++) {
      const label = labels.charCodeAt(index);
      const color =
        label === data.selected_label
          ? [105, 224, 189]
          : label === 255
            ? [11, 14, 17]
            : [86, 97, 108];
      image.data.set([...color, 255], index * 4);
    }
    context.putImageData(image, 0, 0);
  }, [data]);
  return (
    <canvas
      ref={canvas}
      width={data.width}
      height={data.height}
      role="img"
      aria-label="Depth-aligned person mask. Selected person shown in green."
    />
  );
}

function PhotoRGB({ sourcePath }: { sourcePath: string }) {
  const { settings } = useSettings();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  return (
    <figure className={styles.previewFigure}>
      <div className={styles.previewMedia}>
        {failed ? (
          <div className={styles.previewError} role="status">
            <p className="hint">RGB preview unavailable.</p>
            <button
              onClick={() => {
                setAttempt((value) => value + 1);
                setFailed(false);
              }}
            >
              Retry RGB preview
            </button>
          </div>
        ) : (
          <Image
            src={apiUrl(settings, "/resources/photo/preview", {
              path: sourcePath,
              retry: String(attempt),
            })}
            alt="Original RGB photo"
            fill
            unoptimized
            sizes="(max-width: 600px) 100vw, 320px"
            onError={() => setFailed(true)}
          />
        )}
      </div>
      <figcaption className="hint">Original RGB</figcaption>
    </figure>
  );
}

export function AnalysisMaskResult({
  path,
  sourcePath,
}: {
  path: string;
  sourcePath: string;
}) {
  const { data, error, retry } = useAnalysisArtifact<MaskPreview>(
    path,
    "mask-preview.json",
  );
  return data ? (
    <div>
      <div className={styles.previewPair}>
        <PhotoRGB key={sourcePath} sourcePath={sourcePath} />
        <figure className={styles.previewFigure}>
          <div className={styles.previewMedia}>
            <MaskCanvas data={data} />
          </div>
          <figcaption className="hint">
            Person mask · Depth image coordinates
          </figcaption>
        </figure>
      </div>
      <p className={`hint ${styles.previewMetadata}`}>
        Frame {data.frame_id} · Body {data.body_id} · {data.width} ×{" "}
        {data.height} · {data.target_pixels.toLocaleString()} person pixels
      </p>
    </div>
  ) : (
    <LoadState error={error} retry={retry} />
  );
}

export function AnalysisCloudResult({ path }: { path: string }) {
  const { settings } = useSettings();
  const { data, error, retry } = useAnalysisArtifact<CloudPreview>(
    path,
    "cloud-preview.json",
  );
  const [backOnly, setBackOnly] = useState(false);
  const [showFloor, setShowFloor] = useState(true);
  if (!data) return <LoadState error={error} retry={retry} />;
  const plane = data.floor_calibration.result.plane;
  const points = backOnly
    ? data.points_camera_mm.filter((_, index) => data.back[index])
    : data.points_camera_mm;
  const fixed = (values: number[]) =>
    `[${values.map((value) => value.toFixed(3)).join(", ")}]`;
  return (
    <section aria-label="Calibrated back cloud result">
      <div className={styles.resultToolbar}>
        <label>
          <input
            type="checkbox"
            checked={backOnly}
            onChange={(event) => setBackOnly(event.target.checked)}
          />{" "}
          Back only
        </label>
        <label>
          <input
            type="checkbox"
            checked={showFloor}
            onChange={(event) => setShowFloor(event.target.checked)}
          />{" "}
          Show floor
        </label>
        <a
          className="text-link"
          href={apiUrl(settings, "/analyses/file", {
            path,
            artifact: "cloud.json",
          })}
          download
        >
          Download full cloud JSON
        </a>
      </div>
      <PointCloudScene
        points={points}
        highlighted={backOnly ? undefined : data.back}
        gravity={null}
        plane={plane}
        live={false}
        statusLabel="CALIBRATED BACK"
        showFloor={showFloor}
      />
      <p className="hint">
        Green: back candidate · Gray: remaining person points · +Y = -n · Camera
        origin retained · Preview sampling only
      </p>
      <dl className={styles.coefficients}>
        <dt>Back / person points</dt>
        <dd>
          {data.quality.back_points.toLocaleString()} /{" "}
          {data.quality.body_points.toLocaleString()}
        </dd>
        <dt>Torso yaw</dt>
        <dd>{data.quality.yaw_degrees.toFixed(2)}°</dd>
        <dt>Height above floor</dt>
        <dd>
          {data.quality.height_range_mm
            .map((value) => value.toFixed(1))
            .join(" – ")}{" "}
          mm
        </dd>
        <dt>n / unit up normal</dt>
        <dd>{fixed(plane.n)}</dd>
        <dt>p / mm</dt>
        <dd>{fixed(plane.p)}</dd>
        <dt>d / mm</dt>
        <dd>{plane.d.toFixed(3)}</dd>
      </dl>
    </section>
  );
}
