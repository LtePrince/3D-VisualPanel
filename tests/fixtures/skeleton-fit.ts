import type { SkeletonFit } from "../../src/types/skeleton";

type FitV2 = Extract<SkeletonFit, { schema_version: "pdse.skeleton.v2" }>;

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
