"use client";
import { useEffect, useRef, useState } from "react";
import { nearestFrame } from "@/lib/results/parse";
import type { Recording } from "@/types/results";
export function usePlayback(recording: Recording | null) {
  const [index, setIndex] = useState(0),
    [playing, setPlaying] = useState(false),
    [speed, setSpeed] = useState(1);
  const indexRef = useRef(index);
  useEffect(() => {
    indexRef.current = index;
  }, [index]);
  useEffect(() => {
    if (!playing || !recording || recording.kind === "photo") return;
    const data = recording;
    const started = performance.now(),
      origin =
        data.frames[Math.min(indexRef.current, data.frames.length - 1)].time;
    let animation = 0;
    function tick(now: number) {
      const time = origin + ((now - started) / 1000) * speed;
      // Hold each capture until the next capture timestamp, including long gaps.
      let next = nearestFrame(data, time);
      if (data.frames[next].time > time && next > 0) next--;
      if (time >= data.frames[data.frames.length - 1].time) {
        setIndex(0);
        setPlaying(false);
        return;
      }
      setIndex(next);
      animation = requestAnimationFrame(tick);
    }
    animation = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animation);
  }, [playing, recording, speed]);
  function seek(next: number) {
    setPlaying(false);
    setIndex(Math.max(0, Math.min((recording?.frames.length ?? 1) - 1, next)));
  }
  function toggle() {
    if (!recording || recording.kind === "photo") return;
    if (!playing && index >= recording.frames.length - 1) setIndex(0);
    setPlaying((v) => !v);
  }
  return {
    index,
    playing,
    speed,
    setSpeed,
    seek,
    toggle,
    selectIndex: setIndex,
    pause: () => setPlaying(false),
  };
}
