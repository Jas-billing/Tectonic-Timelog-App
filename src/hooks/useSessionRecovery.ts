import { useEffect, useRef } from "react";
import { supabase } from "../lib/supabase";

// On developer dashboard load, mark stale active sessions (idle > 5 min) as
// recovered_after_browser_close so they can't run forever.
export function useSessionRecovery(enabled: boolean, onRecovered: (count: number) => void) {
  const ran = useRef(false);
  useEffect(() => {
    if (!enabled || ran.current) return;
    ran.current = true;
    void (async () => {
      const { data, error } = await supabase.rpc("recover_stale_sessions");
      if (!error) onRecovered(data ?? 0);
    })();
  }, [enabled, onRecovered]);
}
