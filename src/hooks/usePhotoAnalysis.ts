"use client";

import { useEffect, useState } from "react";
import { useSettings } from "@/contexts/SettingsContext";
import {
  readLatestAnalysis,
  readAnalysisArtifact,
  startPhotoAnalysis,
} from "@/lib/api/analysis";
import { stopJob } from "@/lib/api/client";
import type {
  AnalysisArtifacts,
  AnalysisInputs,
  AnalysisManifest,
} from "@/types/analysis";
import { jobActive, type Job } from "@/types/resources";

export function usePhotoAnalysis(
  inputs: AnalysisInputs,
  jobs: Job[],
  update: (job: Job) => void,
) {
  const { settings } = useSettings();
  const [manifest, setManifest] = useState<AnalysisManifest | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [startedId, setStartedId] = useState("");
  const [reload, setReload] = useState(0);
  const job = jobs.find(
    (item) =>
      item.kind === "analysis" &&
      item.analysis_inputs?.source === inputs.source &&
      item.analysis_inputs?.masks === inputs.masks &&
      item.analysis_inputs?.keypoints === inputs.keypoints,
  );
  const { source, masks, keypoints } = inputs;
  const jobRevision = `${job?.id ?? ""}:${job?.analysis_revision ?? 0}:${job?.status ?? ""}`;
  useEffect(() => {
    const controller = new AbortController();
    if (!source || !masks || !keypoints) return () => controller.abort();
    void readLatestAnalysis(
      settings,
      { source, masks, keypoints },
      controller.signal,
    )
      .then((data) => {
        if (controller.signal.aborted) return;
        setManifest(data);
        setError("");
        setLoading(false);
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        setManifest(null);
        setError(cause instanceof Error ? cause.message : String(cause));
        setLoading(false);
      });
    return () => controller.abort();
  }, [settings, source, masks, keypoints, jobRevision, reload]);

  async function start() {
    setSubmitting(true);
    setError("");
    try {
      const started = await startPhotoAnalysis(settings, inputs);
      setStartedId(started.id);
      update(started);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSubmitting(false);
    }
  }
  async function cancel() {
    if (!job || !jobActive(job)) return;
    try {
      update(await stopJob(settings, job.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }
  return {
    manifest,
    error,
    loading,
    submitting,
    startedId,
    job,
    start,
    cancel,
    reload: () => setReload((value) => value + 1),
  };
}

export function useAnalysisArtifact<K extends keyof AnalysisArtifacts>(
  path: string,
  artifact: K,
) {
  const { settings } = useSettings();
  const [data, setData] = useState<AnalysisArtifacts[K] | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void readAnalysisArtifact(settings, path, artifact, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setData(result);
          setError("");
        }
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        setData(null);
        setError(cause instanceof Error ? cause.message : String(cause));
      });
    return () => controller.abort();
  }, [settings, path, artifact, revision]);
  return { data, error, retry: () => setRevision((value) => value + 1) };
}
