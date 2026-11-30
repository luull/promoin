"use client";

import { LoaderCircle } from "lucide-react";

export function ToggleSwitch({
  checked,
  label,
  busy = false,
  disabled = false,
  onChange,
}: {
  checked: boolean;
  /** Dibacakan screen reader, misalnya "Tampilkan Aren Latte di toko". */
  label: string;
  busy?: boolean;
  disabled?: boolean;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      disabled={busy || disabled}
      className={`relative h-8 w-14 shrink-0 rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 disabled:cursor-wait ${
        checked ? "bg-primary" : "bg-border-subtle"
      }`}
    >
      <span
        className={`absolute top-1 grid size-6 place-items-center rounded-full bg-white shadow-sm transition-all ${
          checked ? "left-7" : "left-1"
        }`}
      >
        {busy && (
          <LoaderCircle size={12} className="animate-spin text-secondary" />
        )}
      </span>
    </button>
  );
}
