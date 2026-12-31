"use client";

import { useEffect, useState } from "react";
import { readRigPreview } from "@/lib/api/rig";
import type { Settings } from "@/types/results";
import type { RigLive } from "@/types/rig";

type Preview = {
  id: string;
  data?: RigLive;
  waiting?: boolean;
  error?: string;
};

async function decodeJpeg(base64: string) {
  const image = new Image();
  image.src = "data:image/jpeg;base64," + base64;
  await image.decode();
  return image.src;
}

/** Keep one request in flight and replace both images and the timing readout together. */
export function useRigPreview(settings: Settings, id?: string) {
  const [snapshot, setSnapshot] = useState<Preview>();
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let updated: number | undefined;
    let lastChange = 0;
    const poll = async () => {
      let delay = 500;
      try {
        const data = await readRigPreview(
          settings,
          id,
          AbortSignal.any([controller.signal, AbortSignal.timeout(2500)]),
        );
        if (controller.signal.aborted) return;
        if (!data) {
          setSnapshot({ id, waiting: updated !== undefined });
        } else if (data.updated === updated) {
          if (performance.now() - lastChange > 3000)
            setSnapshot({ id, waiting: true });
          else delay = 200;
        } else {
          const [rgb_a, rgb_b] = await Promise.all([
            decodeJpeg(data.rgb_a),
            decodeJpeg(data.rgb_b),
          ]);
          if (controller.signal.aborted) return;
          updated = data.updated;
          lastChange = performance.now();
          setSnapshot({ id, data: { ...data, rgb_a, rgb_b } });
          delay = 200;
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        setSnapshot({
          id,
          error: error instanceof Error ? error.message : String(error),
        });
        delay = 1000;
      }
      if (!controller.signal.aborted) timer = setTimeout(poll, delay);
    };
    timer = setTimeout(poll, 200);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [settings, id]);

  return snapshot?.id === id ? snapshot : undefined;
}
