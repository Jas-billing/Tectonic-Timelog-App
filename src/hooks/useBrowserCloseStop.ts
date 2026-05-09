import { useEffect } from "react";
import { supabase } from "../lib/supabase";

// Best-effort stop on tab close. Active sessions get stop_reason='browser_closed';
// paused sessions get stop_reason='browser_closed_while_paused'. The DB trigger
// closes any open pause and recomputes net duration on the end_time transition.
export function useBrowserCloseStop(
  activeSessionIds: string[],
  pausedSessionIds: string[],
) {
  useEffect(() => {
    if (activeSessionIds.length === 0 && pausedSessionIds.length === 0) return;

    function buildHandler(ids: string[], reason: "browser_closed" | "browser_closed_while_paused") {
      if (ids.length === 0) return null;
      return () => {
        const url = `${import.meta.env.VITE_SUPABASE_URL}/rest/v1/time_sessions`;
        const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

        const accessToken = (() => {
          try {
            const raw = Object.keys(localStorage).find(
              (k) => k.startsWith("sb-") && k.endsWith("-auth-token"),
            );
            if (!raw) return undefined;
            const v = JSON.parse(localStorage.getItem(raw) ?? "{}");
            return v?.access_token as string | undefined;
          } catch {
            return undefined;
          }
        })();
        if (!accessToken) return;

        const nowIso = new Date().toISOString();
        const idList = ids.map((id) => `"${id}"`).join(",");
        const filter = `id=in.(${idList})&end_time=is.null`;
        const body = JSON.stringify({
          end_time: nowIso,
          auto_stopped: true,
          stop_reason: reason,
        });
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          apikey: anonKey,
          Authorization: `Bearer ${accessToken}`,
          Prefer: "return=minimal",
        };
        try {
          void fetch(`${url}?${filter}`, {
            method: "PATCH",
            headers,
            body,
            keepalive: true,
          });
        } catch {
          // ignore — best effort
        }
      };
    }

    function handler() {
      const a = buildHandler(activeSessionIds, "browser_closed");
      const p = buildHandler(pausedSessionIds, "browser_closed_while_paused");
      a?.();
      p?.();
    }

    window.addEventListener("pagehide", handler);
    window.addEventListener("beforeunload", handler);
    return () => {
      window.removeEventListener("pagehide", handler);
      window.removeEventListener("beforeunload", handler);
    };
  }, [activeSessionIds, pausedSessionIds]);
}
