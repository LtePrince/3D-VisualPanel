"use client";
import { useEffect, useState } from "react";
import { useSettings } from "@/contexts/SettingsContext";
import { useJobs } from "@/hooks/useJobs";
import { stopJob } from "@/lib/api/client";
import {
  getSkeletonCapabilities,
  listSkeletons,
  readSkeletonFit,
  startSkeletonFit,
} from "@/lib/api/skeleton";
import { matchesSkeletonRun } from "@/lib/results/skeleton";
import { jobActive, type Job } from "@/types/resources";
import type {
  SkeletonFit,
  SkeletonFitStrategy,
  SkeletonRun,
  SkeletonSelection,
  SkeletonTemplate,
} from "@/types/skeleton";

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

function load<T>(
  read: (signal: AbortSignal) => Promise<T>,
  receive: (data: T | null, error: string) => void,
) {
  const controller = new AbortController();
  const { signal } = controller;
  read(signal).then(
    (data) => {
      if (!signal.aborted) receive(data, "");
    },
    (error) => {
      if (!signal.aborted) receive(null, message(error));
    },
  );
  return () => controller.abort();
}

type Choice = { id?: string; jobId?: string; error?: string };

export function useSkeletonFit(
  selection: SkeletonSelection | null,
  directory: string,
  playing: boolean,
) {
  const { settings, ready } = useSettings();
  const tasks = useJobs();
  const [revision, setRevision] = useState(0);
  const [pending, setPending] = useState(false);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [models, setModels] = useState<{
    templates: SkeletonTemplate[];
    error: string;
  } | null>(null);
  const [history, setHistory] = useState<{
    items: SkeletonRun[];
    error: string;
  } | null>(null);
  const [loaded, setLoaded] = useState<{
    run: SkeletonRun;
    fit: SkeletonFit | null;
    error: string;
  } | null>(null);

  // An active worker stays cancellable after moving to a different frame.
  const jobs = tasks.jobs.filter(
    (item) => item.kind === "skeleton" && item.directory === directory,
  );
  const active = jobs.find(jobActive) ?? null;
  const tracked = jobs.find((item) => item.id === choice?.jobId);
  const job = active ?? tracked;
  const completedId = jobs.find(
    (item) => item.status === "completed",
  )?.skeleton_id;

  useEffect(() => {
    if (!ready) return;
    return load(
      (signal) => getSkeletonCapabilities(settings, signal),
      (templates, error) => setModels({ templates: templates ?? [], error }),
    );
  }, [settings, ready, revision]);

  useEffect(() => {
    if (!ready) return;
    return load(
      (signal) => listSkeletons(settings, signal),
      (items, error) => setHistory({ items: items ?? [], error }),
    );
  }, [ready, settings, revision, completedId]);

  const runs = history?.items ?? [];
  // Only a manual selection can open a different capture as a saved snapshot.
  const selected =
    runs.find((run) =>
      choice?.id
        ? run.id === choice.id
        : tracked?.status === "completed" &&
          run.id === tracked.skeleton_id &&
          run.version === tracked.version &&
          run.gender === tracked.gender &&
          (run.fit_strategy ?? "keypoints") ===
            (tracked.fit_strategy ?? "keypoints") &&
          matchesSkeletonRun(run, selection),
    ) ?? null;
  useEffect(() => {
    if (!selected) return;
    return load(
      (signal) => readSkeletonFit(settings, selected, signal),
      (fit, error) => setLoaded({ run: selected, fit, error }),
    );
  }, [settings, selected]);
  const result = loaded?.run === selected ? loaded : null;
  const busy = pending || tasks.jobs.some(jobActive);
  const standalone = !!selected && !matchesSkeletonRun(selected, selection);
  const canFit = ready && !playing && !!selection && !busy && !standalone;

  async function submit(request: Promise<Job>, id?: string) {
    const submitting = { id };
    setChoice(submitting);
    setPending(true);
    let next: Choice;
    try {
      const task = await request;
      tasks.update(task);
      next = { id, jobId: task.id };
    } catch (error) {
      next = { id, error: message(error) };
    }
    // A late response still updates the worker, but cannot take over a new selection.
    setChoice((current) => (current === submitting ? next : current));
    setPending(false);
  }

  function start(template: SkeletonTemplate, fitStrategy: SkeletonFitStrategy) {
    if (canFit && selection)
      return submit(
        startSkeletonFit(settings, selection, template, fitStrategy),
      );
  }
  function cancel() {
    if (!pending && active?.status === "running")
      return submit(stopJob(settings, active.id), choice?.id);
  }
  function close() {
    setChoice(null);
    setLoaded(null);
  }
  return {
    templates: models?.templates ?? [],
    modelHint: models ? models.error : "Loading SKEL models…",
    canFit,
    start,
    cancel,
    active,
    job,
    pending,
    busy,
    playing,
    fit: result?.fit ?? null,
    selected,
    standalone,
    runs,
    close,
    reload: () => setRevision((value) => value + 1),
    open: (id: string) => setChoice({ id }),
    loading: !history || (!!selected && !result),
    fileError: result?.error || history?.error || "",
    error:
      choice?.error ||
      (job?.status === "failed" &&
        (job.error || job.error_code || "SKEL fit failed.")) ||
      (active && tasks.error) ||
      "",
  };
}

export type SkeletonFitState = ReturnType<typeof useSkeletonFit>;
