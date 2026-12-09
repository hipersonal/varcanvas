// Toast — bottom-floating, non-blocking notification (TOK-22)
// Renders into a portal above the status bar. Non-blocking: pointer events
// only on the toast itself, not the overlay.

import { useEffect, useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import './Toast.css';

export type ToastSeverity = 'info' | 'success' | 'warning' | 'error';

export interface ToastAction {
  label:    string;
  onClick:  () => void;
  variant?: 'primary' | 'secondary';
}

export interface ToastOptions {
  id?:         string;
  severity?:   ToastSeverity;
  message:     string;
  actions?:    ToastAction[];
  duration?:   number;   // ms; 0 = no auto-dismiss
}

export interface ToastEntry extends Required<Pick<ToastOptions, 'id' | 'severity' | 'message' | 'duration'>> {
  actions: ToastAction[];
}

// ── useToast hook ──────────────────────────────────────────────────────────

let _nextId = 1;

export function useToast() {
  const [toasts, setToasts] = useState<ToastEntry[]>([]);

  const show = useCallback((opts: ToastOptions) => {
    const entry: ToastEntry = {
      id:       opts.id ?? String(_nextId++),
      severity: opts.severity ?? 'info',
      message:  opts.message,
      actions:  opts.actions ?? [],
      duration: opts.duration ?? 5000,
    };
    setToasts(prev => [...prev.filter(t => t.id !== entry.id), entry]);
    return entry.id;
  }, []);

  const dismiss = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const dismissAll = useCallback(() => setToasts([]), []);

  return { toasts, show, dismiss, dismissAll };
}

// ── ToastContainer ────────────────────────────────────────────────────────

interface ContainerProps {
  toasts:   ToastEntry[];
  onDismiss: (id: string) => void;
  theme?:   'light' | 'dark';
}

export function ToastContainer({ toasts, onDismiss, theme = 'light' }: ContainerProps) {
  if (toasts.length === 0) { return null; }
  return createPortal(
    <div data-theme={theme} className="toast-root" aria-live="polite" aria-atomic="false">
      {toasts.map(t => (
        <ToastItem key={t.id} entry={t} onDismiss={onDismiss} />
      ))}
    </div>,
    document.body,
  );
}

// ── ToastItem ─────────────────────────────────────────────────────────────

function ToastItem({ entry, onDismiss }: { entry: ToastEntry; onDismiss: (id: string) => void }) {
  useEffect(() => {
    if (entry.duration <= 0) { return; }
    const timer = setTimeout(() => onDismiss(entry.id), entry.duration);
    return () => clearTimeout(timer);
  }, [entry.id, entry.duration, onDismiss]);

  return (
    <div className={`toast toast--${entry.severity}`} role="status">
      <div className="toast__stripe" aria-hidden="true" />

      <div className="toast__body">
        <p className="toast__message">{entry.message}</p>
      </div>

      {entry.actions.length > 0 && (
        <div className="toast__actions">
          {entry.actions.map((a, i) => (
            <button
              key={i}
              className={`toast__btn toast__btn--${a.variant ?? (i === 0 ? 'primary' : 'secondary')}`}
              onClick={() => { a.onClick(); onDismiss(entry.id); }}
            >
              {a.label}
            </button>
          ))}
        </div>
      )}

      <button
        className="toast__close"
        onClick={() => onDismiss(entry.id)}
        title="Dismiss"
        aria-label="Dismiss notification"
      >
        <X size={12} strokeWidth={1.5} />
      </button>
    </div>
  );
}
