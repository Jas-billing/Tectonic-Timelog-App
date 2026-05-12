// Feature flags read from build-time env vars.
// Vercel preview deployments set VITE_ENABLE_TASKS=true; production leaves
// it unset/false until the work-item module graduates.
export const FEATURES = {
  WORK_ITEMS: (import.meta.env.VITE_ENABLE_TASKS as string | undefined)?.trim() === "true",
} as const;
