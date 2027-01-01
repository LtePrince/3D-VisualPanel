import type { SkeletonFit } from "../../src/types/skeleton";

type FitV2 = Extract<SkeletonFit, { schema_version: "pdse.skeleton.v2" }>;

export function localFit(fit: SkeletonFit, accepted = true) {
  const result = enhancedFit(fit);
  const surface = {
    accepted,
    views: fit.input.camera_mode === "dual" ? ["a", "b"] : ["a"],
    correspondence_count: 120,
    before_rmse_mm: 10,
    after_rmse_mm: accepted ? 8 : 10,
    keypoint_rmse_mm: accepted ? 1.75 : fit.quality.after.weighted_rmse_mm,
    regions: [
      {
        name: "Right foot",
        count: 80,
        before_rmse_mm: 10,
        after_rmse_mm: accepted ? 8 : 10,
      },
      {
        name: "Left forearm",
        count: 40,
        before_rmse_mm: 10,
        after_rmse_mm: accepted ? 8 : 10,
      },
    ],
  } satisfies NonNullable<FitV2["quality"]["surface"]>;
  return {
    ...result,
    fit_strategy: "local_point_cloud" as const,
    quality: { ...result.quality, surface },
  };
}

export function enhancedFit(fit: SkeletonFit): FitV2 {
  const indices = Array.from({ length: 46 }, (_, i) => i);
  return {
    ...fit,
    schema_version: "pdse.skeleton.v2",
    mapping: { ...fit.mapping, version: "k4abt32-skel24.v2" },
    parameters: {
      ...fit.parameters,
      betas: [0.312, -0.07, 0, 0, 0, 0, 0, 0, 0, 0],
    },
    shape: {
      source: "estimated",
      reason: null,
      iterations: 7,
      initial_loss: 1.5,
      final_loss: 0.23,
      segments: [
        {
          name: "shoulder_width",
          observed_mm: 315,
          template_mm: 307,
          estimated_mm: 314,
          weight: 0.5,
        },
      ],
    },
    quality: {
      ...fit.quality,
      shoulders: { width_error_mm: -1, midpoint_error_mm: 0.6 },
      angular_residuals: [
        {
          name: "head",
          kind: "orientation",
          error_before_deg: 15,
          error_after_deg: 3,
          weight: 0.25,
        },
      ],
    },
    optimization: {
      ...fit.optimization,
      pose_names: indices.map((i) => (i === 25 ? "head_twist" : "pose_" + i)),
      initial_poses: indices.map((i) => (i === 25 ? 0.4 : 0)),
      active_pose_indices: indices.slice(0, 45),
      frozen_pose_indices: [45],
      frozen_reasons: { "45": "missing_hand_direction" },
      stages: [
        {
          name: "root",
          iterations: 10,
          initial_loss: 2,
          final_loss: 1,
          termination_reason: "optimizer_stopped",
        },
        {
          name: "pose",
          iterations: 40,
          initial_loss: 1,
          final_loss: 0.08,
          termination_reason: fit.optimization.termination_reason,
        },
      ],
    },
  };
}
