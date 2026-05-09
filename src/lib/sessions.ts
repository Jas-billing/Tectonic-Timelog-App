import { supabase } from "./supabase";
import type { StopReason } from "./constants";
import type { Database } from "./database.types";

type Pause = Database["public"]["Tables"]["time_session_pauses"]["Row"];
type Session = Database["public"]["Tables"]["time_sessions"]["Row"];

// Active elapsed time in seconds: wall clock minus already-banked paused
// time minus the duration of the currently open pause, if any.
export function activeElapsedSeconds(
  session: Pick<Session, "start_time" | "total_paused_seconds">,
  openPause: Pick<Pause, "paused_at"> | null,
  nowMs: number,
): number {
  const startMs = new Date(session.start_time).getTime();
  let elapsed = Math.floor((nowMs - startMs) / 1000) - session.total_paused_seconds;
  if (openPause) {
    const pausedAtMs = new Date(openPause.paused_at).getTime();
    elapsed -= Math.max(0, Math.floor((nowMs - pausedAtMs) / 1000));
  }
  return Math.max(0, elapsed);
}

export function formatActiveElapsed(
  session: Pick<Session, "start_time" | "total_paused_seconds">,
  openPause: Pick<Pause, "paused_at"> | null,
  nowMs: number,
): string {
  const total = activeElapsedSeconds(session, openPause, nowMs);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
}

// Idempotent stop. The DB BEFORE-UPDATE trigger handles closing the open pause
// and setting net duration_seconds; we only set end_time + flag fields.
export async function stopSession(
  sessionId: string,
  endTime: Date,
  reason: StopReason,
  autoStopped: boolean,
): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from("time_sessions")
    .update({
      end_time: endTime.toISOString(),
      auto_stopped: autoStopped,
      stop_reason: reason,
    })
    .eq("id", sessionId)
    .is("end_time", null);
  return { error: error?.message ?? null };
}

export async function pauseSession(
  sessionId: string,
  note?: string,
): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc("pause_session", {
    p_session_id: sessionId,
    p_note: note ?? undefined,
  });
  return { error: error?.message ?? null };
}

export async function resumeSession(
  sessionId: string,
): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc("resume_session", {
    p_session_id: sessionId,
  });
  return { error: error?.message ?? null };
}

export async function extendSession(
  sessionId: string,
  thresholdHours: number,
  newDeadline: Date | null,
): Promise<{ error: string | null }> {
  const { data, error } = await supabase
    .from("time_sessions")
    .select("extension_count, end_time")
    .eq("id", sessionId)
    .maybeSingle();
  if (error) return { error: error.message };
  if (!data) return { error: "Session not found" };
  if (data.end_time != null) return { error: "Session already stopped" };
  const next = (data.extension_count ?? 0) + 1;
  const { error: upErr } = await supabase
    .from("time_sessions")
    .update({
      extension_count: next,
      auto_stop_deadline: newDeadline?.toISOString() ?? null,
      last_modal_threshold: thresholdHours,
    })
    .eq("id", sessionId)
    .is("end_time", null);
  return { error: upErr?.message ?? null };
}
