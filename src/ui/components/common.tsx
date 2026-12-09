import { useEffect, useRef, useState, useSyncExternalStore, createContext, useContext, useCallback } from 'react';
import type { ReactNode, ComponentType } from 'react';
import { settings } from '../services';
import type { AppSettings } from '../../core/storage/settings';

export function useSettings(): AppSettings {
  return useSyncExternalStore(settings.subscribe, settings.get);
}

type IconType = ComponentType<{ size?: number; 'aria-hidden'?: boolean }>;

/** Bouton avec icône ET texte (exigence : icônes explicites accompagnées de texte). */
export function ToolButton(props: {
  icon: IconType;
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  active?: boolean;
  title?: string;
  compact?: boolean;
  onHelp?: () => void;
  variant?: 'primary' | 'danger' | 'ghost';
  testId?: string;
}) {
  const { icon: Icon, label, onClick, disabled, active, title, compact, onHelp, variant, testId } = props;
  return (
    <button
      type="button"
      className={`tool-btn ${active ? 'active' : ''} ${compact ? 'compact' : ''} ${variant ?? ''}`}
      onClick={onClick}
      disabled={disabled}
      title={title ?? label}
      aria-pressed={active === undefined ? undefined : active}
      onMouseEnter={onHelp}
      onFocus={onHelp}
      data-testid={testId}
    >
      <Icon size={18} aria-hidden />
      <span className="tool-label">{label}</span>
    </button>
  );
}

/** Champ numérique tolérant (virgule ou point), validé à Entrée / perte du focus. */
export function NumberField(props: {
  label: string;
  value: number;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  onCommit: (v: number) => void;
  disabled?: boolean;
  help?: string;
  testId?: string;
  decimals?: number;
}) {
  const { label, value, unit, min = -1e6, max = 1e6, step = 1, onCommit, disabled, help, testId, decimals = 3 } = props;
  const fmt = useCallback((v: number) => {
    const r = Math.round(v * 10 ** decimals) / 10 ** decimals;
    return String(Object.is(r, -0) ? 0 : r).replace('.', ',');
  }, [decimals]);
  const [text, setText] = useState(fmt(value));
  const [error, setError] = useState(false);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(fmt(value));
  }, [value, fmt]);
  const commit = (raw: string) => {
    const v = Number(raw.replace(',', '.').replace(/\s/g, ''));
    if (!raw.trim() || !Number.isFinite(v)) {
      setError(true);
      setText(fmt(value));
      setTimeout(() => setError(false), 1200);
      return;
    }
    const clamped = Math.min(max, Math.max(min, v));
    setText(fmt(clamped));
    if (Math.abs(clamped - value) > 1e-9) onCommit(clamped);
  };
  const id = useRef('nf-' + Math.random().toString(36).slice(2)).current;
  return (
    <label className={`number-field ${error ? 'error' : ''}`} htmlFor={id} title={help}>
      <span className="nf-label">{label}</span>
      <span className="nf-input">
        <input
          id={id}
          data-testid={testId}
          type="text"
          inputMode="decimal"
          value={text}
          disabled={disabled}
          onFocus={(e) => { focused.current = true; e.target.select(); }}
          onBlur={(e) => { focused.current = false; commit(e.target.value); }}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { commit((e.target as HTMLInputElement).value); (e.target as HTMLInputElement).select(); }
            else if (e.key === 'Escape') { setText(fmt(value)); (e.target as HTMLInputElement).blur(); }
            else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault();
              const cur = Number(text.replace(',', '.'));
              const base = Number.isFinite(cur) ? cur : value;
              const k = e.shiftKey ? 10 : 1;
              const next = Math.min(max, Math.max(min, base + (e.key === 'ArrowUp' ? step : -step) * k));
              const r = Math.round(next * 1e6) / 1e6;
              setText(fmt(r));
              onCommit(r);
            }
          }}
        />
        {unit && <span className="nf-unit">{unit}</span>}
      </span>
    </label>
  );
}

// ---------- Dialogues et notifications ----------
interface DialogRequest {
  kind: 'confirm' | 'prompt' | 'alert';
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  defaultValue?: string;
  resolve: (v: string | boolean | null) => void;
}

interface Toast { id: number; text: string; kind: 'info' | 'success' | 'error' }

interface UiApi {
  confirm(o: { title: string; message?: ReactNode; confirmLabel?: string; danger?: boolean }): Promise<boolean>;
  prompt(o: { title: string; message?: ReactNode; defaultValue?: string; confirmLabel?: string }): Promise<string | null>;
  alert(o: { title: string; message?: ReactNode }): Promise<void>;
  toast(text: string, kind?: Toast['kind']): void;
}

const UiContext = createContext<UiApi | null>(null);
export const useUi = () => useContext(UiContext)!;

export function UiProvider({ children }: { children: ReactNode }) {
  const [dialog, setDialog] = useState<DialogRequest | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [value, setValue] = useState('');
  const api = useRef<UiApi>({
    confirm: (o) => new Promise((resolve) => setDialog({ kind: 'confirm', ...o, resolve: (v) => resolve(!!v) })),
    prompt: (o) => new Promise((resolve) => { setValue(o.defaultValue ?? ''); setDialog({ kind: 'prompt', ...o, resolve: (v) => resolve(typeof v === 'string' ? v : null) }); }),
    alert: (o) => new Promise<void>((resolve) => setDialog({ kind: 'alert', ...o, resolve: () => resolve() })),
    toast: (text, kind = 'info') => {
      const id = Date.now() + Math.random();
      setToasts((t) => [...t, { id, text, kind }]);
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
    },
  }).current;
  const close = (v: string | boolean | null) => {
    dialog?.resolve(v);
    setDialog(null);
  };
  return (
    <UiContext.Provider value={api}>
      {children}
      {dialog && (
        <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close(dialog.kind === 'alert' ? true : null)}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="dlg-title"
            onKeyDown={(e) => { if (e.key === 'Escape') close(dialog.kind === 'alert' ? true : null); }}>
            <h2 id="dlg-title">{dialog.title}</h2>
            {dialog.message && <div className="modal-body">{dialog.message}</div>}
            {dialog.kind === 'prompt' && (
              <input className="text-input" autoFocus value={value} onChange={(e) => setValue(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && close(value)} data-testid="prompt-input" />
            )}
            <div className="modal-actions">
              {dialog.kind !== 'alert' && <button type="button" className="btn" onClick={() => close(null)}>Annuler</button>}
              <button type="button" autoFocus={dialog.kind !== 'prompt'} className={`btn ${dialog.danger ? 'danger' : 'primary'}`}
                data-testid="dialog-confirm"
                onClick={() => close(dialog.kind === 'prompt' ? value : true)}>
                {dialog.confirmLabel ?? 'OK'}
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}
      </div>
    </UiContext.Provider>
  );
}

/**
 * Accessibilité des fenêtres : le focus entre dans la fenêtre, Tab y reste enfermé, Échap la ferme,
 * et le focus revient à l'élément qui l'avait ouverte.
 */
export function useDialogFocus<T extends HTMLElement>(onClose: () => void) {
  const ref = useRef<T>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const el = ref.current;
    const previous = document.activeElement as HTMLElement | null;
    const focusables = () => Array.from(el?.querySelectorAll<HTMLElement>('button, [href], input:not([type=hidden]), select, textarea, [tabindex]:not([tabindex="-1"])') ?? []).filter((x) => !x.hasAttribute('disabled') && x.offsetParent !== null);
    const first = focusables().find((x) => x.tagName !== 'BUTTON' || !/Annuler|Fermer/.test(x.textContent ?? '')) ?? focusables()[0];
    (first ?? el)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); close.current(); return; }
      if (e.key !== 'Tab') return;
      const f = focusables();
      if (!f.length) { e.preventDefault(); return; }
      const i = f.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && (i <= 0)) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && (i === f.length - 1)) { e.preventDefault(); f[0].focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('keydown', onKey, true); previous?.focus?.(); };
  }, []);
  return ref;
}
