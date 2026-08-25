import type { PathfinderConfig } from "./types.js";

// .pf/config.json shape and defaults (SPEC.md §3, §4.6). Runtime loading/writing
// lands with the deterministic core (milestone 2+); this is the shape stub only.
export const DEFAULT_CONFIG: PathfinderConfig = {
  language: "typescript",
  mode: "manual",
};
