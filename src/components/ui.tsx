import type { ButtonHTMLAttributes, InputHTMLAttributes, LabelHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";
const BUTTON: Record<ButtonVariant, string> = {
  primary: "bg-brand-600 text-white border-brand-600 hover:bg-brand-700",
  secondary: "bg-white text-[#344054] border-[#d0d5dd] hover:bg-gray-50",
  danger: "bg-white text-[#b42318] border-[#fda29b] hover:bg-red-50",
  ghost: "bg-transparent text-[#344054] border-transparent hover:bg-gray-100",
};

export function buttonClass(variant: ButtonVariant = "secondary", extra?: string) {
  return cx(
    "inline-flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg border px-3.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60",
    BUTTON[variant],
    extra,
  );
}

export function Button({
  variant = "secondary",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return <button className={buttonClass(variant, className)} {...props} />;
}

export function Label({ className, ...props }: LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cx("text-sm font-semibold text-[#344054]", className)} {...props} />;
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cx(
        "min-h-10 w-full rounded-lg border border-[#d0d5dd] bg-white px-3 text-sm text-ink placeholder:text-subtle focus:border-brand-600 focus:outline-none",
        className,
      )}
      {...props}
    />
  );
}

export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cx("min-h-10 rounded-lg border border-[#d0d5dd] bg-white px-3 text-sm text-[#344054]", className)}
      {...props}
    />
  );
}

export function Field({ label, htmlFor, hint, children }: { label: string; htmlFor: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint ? <p className="text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cx("rounded-xl border border-line bg-white p-5", className)}>{children}</section>;
}

type AlertTone = "info" | "error" | "success" | "warning";
const ALERT: Record<AlertTone, string> = {
  info: "bg-[#eff8ff] border-[#b2ddff] text-[#194185]",
  error: "bg-[#fef3f2] border-[#fecdca] text-[#7a271a]",
  success: "bg-[#ecfdf3] border-[#abefc6] text-[#085d3a]",
  warning: "bg-[#fffaeb] border-[#fedf89] text-[#7a2e0e]",
};

export function Alert({ tone = "info", children }: { tone?: AlertTone; children: ReactNode }) {
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cx("rounded-lg border px-4 py-3 text-sm leading-relaxed", ALERT[tone])}>
      {children}
    </div>
  );
}

export function Badge({ children, tone = "gray" }: { children: ReactNode; tone?: "gray" | "brand" | "purple" | "blue" }) {
  const tones = {
    gray: "bg-[#f2f4f7] text-[#344054]",
    brand: "bg-brand-100 text-brand-700",
    purple: "bg-[#f4ebff] text-[#53389e]",
    blue: "bg-[#eff8ff] text-[#175cd3]",
  };
  return <span className={cx("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap", tones[tone])}>{children}</span>;
}

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex flex-col gap-1.5">
        <h1 className="font-display text-[28px] font-bold tracking-tight">{title}</h1>
        {description ? <p className="text-sm text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2.5">{actions}</div> : null}
    </div>
  );
}

export { cx };
