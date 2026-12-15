"use client";

import { useEffect, useState } from "react";
import { readSkeletonMesh } from "@/lib/api/skeleton";
import type { createMeshRenderer } from "@/lib/visualization/skel-mesh";
import type { MeshData } from "@/types/skeleton";

type MeshRenderer = ReturnType<typeof createMeshRenderer>;

export function useMeshLayer(
  renderer: MeshRenderer | null,
  resourceDir: string,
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
    readSkeletonMesh({ resourceDir }, runId, kind, signal)
      .then((bytes) => {
        if (signal.aborted) return;
        worker = new Worker(
          new URL("../lib/results/skel-obj.worker.ts", import.meta.url),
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
  }, [enabled, kind, renderer, runId, resourceDir]);
  return status;
}
