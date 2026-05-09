import { useState } from "react";

export function ReasonModal({
  title,
  description,
  confirmLabel,
  confirmDanger = false,
  onClose,
  onConfirm,
}: {
  title: string;
  description?: string;
  confirmLabel: string;
  confirmDanger?: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<{ error: string | null }>;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!reason.trim()) {
      setError("Reason is required.");
      return;
    }
    setBusy(true);
    setError(null);
    const res = await onConfirm(reason.trim());
    setBusy(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    onClose();
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2>{title}</h2>
        {description && <p className="muted small" style={{ marginTop: -8 }}>{description}</p>}
        <label>
          <span>Reason / note (required)</span>
          <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} required />
        </label>
        {error && <div className="error">{error}</div>}
        <div className="modal-actions">
          <button type="button" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className={confirmDanger ? "danger" : "primary"} disabled={busy}>
            {busy ? "Saving…" : confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
