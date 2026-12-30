import { AlertTriangle, CheckCircle2, WifiOff, X } from 'lucide-react';

export interface ToastMessage {
  id: number;
  type: 'error' | 'success' | 'offline';
  text: string;
}

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  if (!toast) return null;

  const styles =
    toast.type === 'success'
      ? 'bg-emerald-950/95 border-emerald-500/40 text-emerald-200'
      : toast.type === 'offline'
        ? 'bg-amber-950/95 border-amber-500/40 text-amber-200'
        : 'bg-rose-950/95 border-rose-500/40 text-rose-200';

  const Icon =
    toast.type === 'success'
      ? CheckCircle2
      : toast.type === 'offline'
        ? WifiOff
        : AlertTriangle;

  return (
    <div className="fixed bottom-5 left-4 right-4 z-50 mx-auto max-w-md">
      <div
        className={`flex items-start gap-2.5 rounded-2xl border p-3.5 text-xs shadow-xl backdrop-blur-md ${styles}`}
      >
        <Icon className="mt-0.5 h-4 w-4 shrink-0" />
        <p className="flex-1 leading-relaxed font-medium">{toast.text}</p>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded-lg p-0.5 opacity-80 hover:opacity-100"
          aria-label="Kapat"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
