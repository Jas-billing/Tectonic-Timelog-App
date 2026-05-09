import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import type { ReactNode } from "react";

export type ToastAction = {
  label: string;
  onClick: () => void;
  /** When set, styles the button in the danger color. */
  danger?: boolean;
};

type Toast = {
  id: number;
  message: string;
  kind: "info" | "success" | "warn" | "error";
  actions?: ToastAction[];
  /** Auto-dismiss after this many ms. Toasts with actions default to sticky. */
  durationMs: number;
};

type ToastApi = {
  show: (
    message: string,
    kind?: Toast["kind"],
    options?: { actions?: ToastAction[]; durationMs?: number },
  ) => void;
};

const ToastContext = createContext<ToastApi | undefined>(undefined);

let nextId = 1;
const STICKY = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const show = useCallback<ToastApi["show"]>((message, kind = "info", options) => {
    const id = nextId++;
    const hasActions = (options?.actions?.length ?? 0) > 0;
    const durationMs = options?.durationMs ?? (hasActions ? STICKY : 5000);
    setToasts((prev) => [...prev, { id, message, kind, actions: options?.actions, durationMs }]);
    if (durationMs > 0) {
      window.setTimeout(() => dismiss(id), durationMs);
    }
  }, [dismiss]);

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind}`}>
            <div className="toast-body">{t.message}</div>
            {(t.actions?.length ?? 0) > 0 && (
              <div className="toast-actions">
                {t.actions!.map((a) => (
                  <button
                    key={a.label}
                    type="button"
                    className={a.danger ? "danger" : ""}
                    onClick={() => {
                      try {
                        a.onClick();
                      } finally {
                        dismiss(t.id);
                      }
                    }}
                  >
                    {a.label}
                  </button>
                ))}
                <button type="button" className="ghost" onClick={() => dismiss(t.id)} title="Dismiss">
                  <span className="icon sm">close</span>
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside ToastProvider");
  return ctx;
}
