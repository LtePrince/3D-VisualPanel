"use client";

import { useState } from "react";
import { startCapture } from "@/lib/api/jobs";
import { startRigRecording } from "@/lib/api/rig";
import {
  RIG_DESTINATIONS,
  RIG_PREVIEW_SETTINGS,
  RIG_SYNC_DEFAULTS,
} from "@/lib/config";
import { isRigRecording, jobActive } from "@/types/resources";
import { useJobs } from "./useJobs";
import { useResources } from "./useResources";
import { useRigDevices } from "./useRigDevices";

type Stream = { color: string; depth: string; fps: number };

export function useRecording() {
  const { settings, directory } = useResources();
  const tasks = useJobs();
  const [dualMode, setDualMode] = useState(false);
  const [photoMode, setPhotoMode] = useState(false);
  const [name, setName] = useState("femto-bolt");
  const [delay, setDelay] = useState(0);
  const [count, setCount] = useState(1);
  const [duration, setDuration] = useState(20);
  const [singleStream, setSingleStream] = useState<Stream>({
    color: "720p",
    depth: "NFOV_UNBINNED",
    fps: 15,
  });
  const [dualStream, setDualStream] = useState<Stream>(RIG_PREVIEW_SETTINGS);
  const [config, setConfig] = useState(RIG_SYNC_DEFAULTS);
  const [submitting, setSubmitting] = useState(false);
  const [submittedId, setSubmittedId] = useState<string>();
  const [error, setError] = useState("");

  const jobs = tasks.jobs.filter(
    (job) =>
      job.kind === "recording" ||
      job.kind === "photo" ||
      isRigRecording(job.kind),
  );
  // A running recording survives navigation. Reattach its preview without
  // scanning occupied cameras or changing the next recording's preferences.
  const active = jobs.find(jobActive);
  const dual = active ? isRigRecording(active.kind) : dualMode;
  // A session started elsewhere exposes the schedule, but never the draft
  // stream configuration or USB assignments currently in this form.
  const attached =
    dual && active && active.id !== submittedId ? active : undefined;
  const photo = active
    ? active.kind === "photo" || active.kind === "rig_photo"
    : photoMode;
  const locked = submitting || tasks.jobs.some(jobActive);
  const cameras = useRigDevices(settings, !dual || locked, true);
  const canStart = !locked && !!name.trim() && (!dual || !!cameras.pair);
  const stream = dual ? dualStream : singleStream;
  const folder = RIG_DESTINATIONS[photo ? "rig_photo" : "rig_recording"];

  function updateStream(changes: Partial<Stream>) {
    const next = { ...stream, ...changes };
    if (next.depth === "WFOV_UNBINNED" && next.fps === 30) next.fps = 15;
    if (dual) setDualStream(next);
    else setSingleStream(next);
  }

  function submit() {
    const { color, depth, fps } = stream;
    if (!dual) {
      return startCapture(
        settings,
        photo
          ? { kind: "photo", name, delay, count, color, depth }
          : { kind: "recording", name, duration, color, depth, fps },
      );
    }
    if (!cameras.pair) throw Error("Select two cameras.");
    return startRigRecording(settings, {
      ...cameras.pair,
      ...config,
      name,
      color,
      depth,
      fps: photo ? RIG_PREVIEW_SETTINGS.fps : fps,
      tolerance_us: RIG_PREVIEW_SETTINGS.tolerance_us,
      ...(photo ? { count, delay } : { duration }),
    });
  }

  async function start() {
    if (!canStart) return;
    setSubmitting(true);
    setError("");
    try {
      const job = await submit();
      setSubmittedId(job.id);
      tasks.update(job);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSubmitting(false);
    }
  }

  return {
    settings,
    jobs,
    active,
    attached,
    previewJob:
      active ?? jobs.find((job) => job.kind === "photo" && !!job.preview_until),
    update: tasks.update,
    locked,
    dual,
    photo,
    toggleDual: () => {
      setDualMode(!dual);
      setError("");
    },
    togglePhoto: () => {
      setPhotoMode(!photo);
      setError("");
    },
    name,
    setName,
    delay,
    setDelay,
    count,
    setCount,
    duration,
    setDuration,
    stream,
    updateStream,
    cameras,
    config,
    setConfig,
    destination: `${active?.directory || directory || settings.resourceDir}/${folder}/`,
    submitting,
    start,
    canStart,
    error: cameras.error || error || tasks.error,
  };
}

export type RecordingController = ReturnType<typeof useRecording>;
