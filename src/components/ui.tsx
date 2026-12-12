import { X } from "@phosphor-icons/react";
import { Link } from "react-router-dom";
import { createPortal } from "react-dom";
import { useEffect, useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { tk, label as human } from "../lib/format";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
export { cx };

/* ------------------------------- buttons ------------------------------ */
type BtnVariant = "primary" | "secondary" | "ghost" | "danger";
export function Button({
  variant = "secondary", size = "md", className, loading, children, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: "sm" | "md"; loading?: boolean }) {
  const base = "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[6px] font-medium transition-[background-color,transform,border-color] duration-150 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none";
  const sizes = { sm: "h-8 px-3 text-[13px]", md: "h-10 px-4 text-sm" };
  const variants: Record<BtnVariant, string> = {
    primary: "bg-ink text-on-ink hover:bg-ink-hover",
    secondary: "bg-surface text-ink border border-line hover:border-line-strong hover:bg-sunken",
    ghost: "text-ink-soft hover:bg-sunken",
    danger: "bg-surface text-red-fg border border-line hover:bg-red-bg",
  };
  return (
    <button className={cx(base, sizes[size], variants[variant], className)} disabled={loading || rest.disabled} {...rest}>
      {loading ? <span className="size-3.5 rounded-full border-2 border-current border-t-transparent animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
}

/* -------------------------------- forms ------------------------------- */
const control = "w-full rounded-[6px] border border-line bg-surface px-3 text-[15px] text-ink placeholder:text-muted/80 transition-colors hover:border-line-strong focus:border-ink focus:shadow-[0_0_0_1px_var(--c-ink)] focus-visible:outline-none";

export function Field({ label, hint, error, children, className }: { label: string; hint?: string; error?: string; children: (id: string) => ReactNode; className?: string }) {
  const id = useId();
  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-[13px] font-medium text-ink-soft">{label}</label>
      {children(id)}
      {hint && !error ? <p className="text-xs text-muted">{hint}</p> : null}
      {error ? <p className="text-xs text-red-fg">{error}</p> : null}
    </div>
  );
}
export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(control, "h-10", p.className)} />;
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={3} {...p} className={cx(control, "py-2 leading-relaxed", p.className)} />;
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(control, "h-10 pr-8", p.className)} />;

/* -------------------------------- badges ------------------------------ */
export type Tone = "red" | "blue" | "green" | "yellow" | "neutral";
export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  const tones: Record<Tone, string> = {
    red: "bg-red-bg text-red-fg",
    blue: "bg-blue-bg text-blue-fg",
    green: "bg-green-bg text-green-fg",
    yellow: "bg-yellow-bg text-yellow-fg",
    neutral: "bg-sunken text-ink-soft border border-line",
  };
  return <span className={cx("inline-flex h-5 items-center rounded-full px-2 text-[10.5px] font-semibold uppercase tracking-[0.05em]", tones[tones[tone] ? tone : "neutral"])}>{children}</span>;
}

const statusTone: Record<string, Tone> = {
  paid: "green", unpaid: "red", partial: "yellow", overdue: "red",
  open: "red", in_progress: "yellow", resolved: "green", closed: "neutral",
  reviewing: "yellow", dismissed: "neutral",
  requested: "blue", approved: "green", declined: "neutral", cancelled: "neutral", ended: "neutral",
  submitted: "blue", acknowledged: "green", withdrawn: "neutral",
  sent: "blue", discussing: "yellow", accepted: "green",
  active: "green", notice: "yellow", urgent: "red", normal: "neutral", low: "neutral",
};
export const StatusBadge = ({ status }: { status: string }) => <Badge tone={statusTone[status] ?? "neutral"}>{human(status)}</Badge>;

/* ------------------------------- layout ------------------------------- */
export const Money = ({ value, className }: { value: number | null | undefined; className?: string }) => (
  <span className={cx("num", className)}>{tk(value)}</span>
);

export function Panel({ children, className, as: As = "section" }: { children: ReactNode; className?: string; as?: "section" | "div" | "article" }) {
  return <As className={cx("rounded-[10px] border border-line bg-surface", className)}>{children}</As>;
}

export function PageHeader({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-[28px] font-semibold leading-[1.15] tracking-[-0.025em] md:text-[32px]">{title}</h1>
        {sub ? <p className="mt-1.5 text-[15px] text-muted">{sub}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2 no-print">{actions}</div> : null}
    </header>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="text-[15px] font-semibold tracking-[-0.01em]">{children}</h2>
      {action}
    </div>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "red" | "green" }) {
  return (
    <div className="flex flex-col gap-1 p-5">
      <span className="text-[13px] text-muted">{label}</span>
      <span className={cx("text-[26px] font-semibold leading-tight tracking-[-0.02em] num", tone === "red" && "text-red-fg", tone === "green" && "text-green-fg")}>{value}</span>
      {hint ? <span className="text-[13px] text-muted">{hint}</span> : null}
    </div>
  );
}

export function Empty({ icon, title, body, action }: { icon: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-4 grid size-11 place-items-center rounded-[10px] border border-line bg-sunken text-muted">{icon}</div>
      <p className="font-medium">{title}</p>
      {body ? <p className="mt-1 max-w-[42ch] text-sm text-muted">{body}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function SkeletonList({ rows = 4 }: { rows?: number }) {
  return (
    <div className="divide-y divide-line" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 px-5 py-4">
          <div className="skeleton h-9 w-9" />
          <div className="flex-1 space-y-2"><div className="skeleton h-3.5 w-2/5" /><div className="skeleton h-3 w-1/4" /></div>
          <div className="skeleton h-4 w-20" />
        </div>
      ))}
    </div>
  );
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-[10px] border border-line bg-red-bg px-4 py-3 text-sm text-red-fg" role="alert">
      <span>{message}</span>
      {onRetry ? <button className="font-medium underline underline-offset-2" onClick={onRetry}>Try again</button> : null}
    </div>
  );
}

/* --------------------------------- tabs -------------------------------- */
export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: string; count?: number }[] }) {
  return (
    <div className="-mx-4 mb-6 overflow-x-auto px-4 sm:mx-0 sm:px-0 no-print" role="tablist">
      <div className="inline-flex gap-1 rounded-[8px] border border-line bg-sunken p-1">
        {items.map((t) => (
          <button
            key={t.value}
            role="tab"
            aria-selected={value === t.value}
            onClick={() => onChange(t.value)}
            className={cx(
              "flex h-8 items-center gap-1.5 whitespace-nowrap rounded-[6px] px-3 text-[13px] font-medium transition-colors",
              value === t.value ? "bg-surface text-ink shadow-[0_1px_2px_rgba(17,17,17,0.06)]" : "text-muted hover:text-ink",
            )}
          >
            {t.label}
            {t.count ? <span className="num rounded-full bg-ink px-1.5 text-[10.5px] leading-4 text-on-ink">{t.count}</span> : null}
          </button>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------- sheet -------------------------------- */
export function Sheet({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  // Portal: page content animates with transform, which would trap a fixed overlay.
  return createPortal(
    <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <div className="fade-in absolute inset-0 bg-[rgba(17,17,17,0.32)]" onClick={onClose} />
      <div className="sheet-in relative flex max-h-[92dvh] w-full flex-col rounded-t-[14px] border border-line bg-surface sm:max-w-lg sm:rounded-[10px]">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="text-base font-semibold">{title}</h2>
          <button onClick={onClose} className="grid size-8 place-items-center rounded-[6px] text-muted hover:bg-sunken hover:text-ink" aria-label="Close"><X size={18} /></button>
        </div>
        <div className="overflow-y-auto px-5 py-5">{children}</div>
        {footer ? <div className="flex justify-end gap-2 border-t border-line px-5 py-4 pb-safe">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

/* ------------------------------ list rows ------------------------------ */
export function Row({ icon, title, meta, right, onClick, to }: { icon?: ReactNode; title: ReactNode; meta?: ReactNode; right?: ReactNode; onClick?: () => void; to?: string }) {
  const inner = (
    <>
      {icon ? <div className="grid size-9 shrink-0 place-items-center rounded-[8px] border border-line bg-sunken text-ink-soft">{icon}</div> : null}
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-medium">{title}</div>
        {meta ? <div className="mt-0.5 truncate text-[13px] text-muted">{meta}</div> : null}
      </div>
      {right ? <div className="flex shrink-0 flex-col items-end gap-1 text-right">{right}</div> : null}
    </>
  );
  const cls = "flex w-full items-center gap-4 px-5 py-3.5 text-left";
  if (to) return <Link to={to} className={cx(cls, "transition-colors hover:bg-sunken")}>{inner}</Link>;
  if (onClick) return <button onClick={onClick} className={cx(cls, "transition-colors hover:bg-sunken")}>{inner}</button>;
  return <div className={cls}>{inner}</div>;
}
