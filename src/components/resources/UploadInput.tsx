"use client";
import type { Resource } from "@/types/resources";

export function UploadInput({
  kind,
  disabled,
  onSelect,
  label = "Upload file",
}: {
  kind: Resource["kind"];
  disabled: boolean;
  onSelect: (files: File[]) => void;
  label?: string;
}) {
  return (
    <label className="field-label">
      {label}
      <input
        key={kind}
        type="file"
        disabled={disabled}
        accept={
          kind === "photo" || kind === "masks"
            ? undefined
            : kind === "json"
              ? ".json"
              : ".mkv"
        }
        {...(kind === "photo" || kind === "masks"
          ? { webkitdirectory: "" }
          : {})}
        onChange={(e) => {
          onSelect(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
    </label>
  );
}
