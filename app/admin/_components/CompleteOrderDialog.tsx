"use client";

import { FormEvent, useEffect, useEffectEvent, useRef, useState } from "react";
import { LoaderCircle, MessageCircle, PackageCheck, X } from "lucide-react";
import { AdminOrder } from "../../lib/admin";
import { BrandKey } from "../../types/products";
import { toLocalPhone } from "../../utils/phone";
import { brandName } from "./orderExport";

/** Data dari aplikasi outlet (Fore, Kopken, dll.) untuk satu brand. */
type PickupInfo = { code: string; name: string };

const MAX_CODE = 30;
const MAX_NAME = 40;

function orderBrands(order: AdminOrder) {
  return [...new Set(order.items.map((item) => item.brand))];
}

/** Pesan WhatsApp ke pembeli, gayanya mengikuti invoice di CardDrawer. */
export function buildPickupMessage(
  order: AdminOrder,
  pickup: Record<string, PickupInfo>,
) {
  let text = `✅ *INFO PENGAMBILAN - PROMOIN*\n`;
  text += `━━━━━━━━━━━━━━━━━━\n\n`;
  text += `Halo ${order.customer_name}, pesanan kamu sudah dibuat di outlet.\n\n`;
  text += `🆔 *No. Pesanan Promoin:* #${order.id}\n\n`;

  for (const brand of orderBrands(order)) {
    const outlet = order.outlets?.[brand as BrandKey];
    const info = pickup[brand];

    text += `☕ *${brandName(brand)}*\n`;
    if (outlet?.name) text += `🏪 *Outlet:* ${outlet.name}\n`;
    text += `🔢 *No. Pesanan Outlet:* ${info?.code.trim() ?? "-"}\n`;
    text += `👤 *Atas Nama:* ${info?.name.trim() ?? order.customer_name}\n`;
    text += `────────────────\n`;

    for (const item of order.items.filter((row) => row.brand === brand)) {
      text += `• ${item.name} x${item.qty}\n`;
      for (const option of item.options) {
        text += `  ${option.name}: ${option.value}\n`;
      }
    }
    text += `\n`;
  }

  text += `━━━━━━━━━━━━━━━━━━\n`;
  text += `📌 Sebutkan *No. Pesanan Outlet* dan *Atas Nama* di atas ke kasir saat mengambil pesanan.\n\n`;
  text += `Terima kasih sudah pesan di Promoin 🙏`;

  return text;
}

export function CompleteOrderDialog({
  order,
  onClose,
  onComplete,
}: {
  order: AdminOrder;
  onClose: () => void;
  /** Mengubah status ke "done". true jika berhasil. */
  onComplete: () => Promise<boolean>;
}) {
  const brandIds = orderBrands(order);
  const [pickup, setPickup] = useState<Record<string, PickupInfo>>(() =>
    Object.fromEntries(
      brandIds.map((brand) => [
        brand,
        { code: "", name: order.customer_name.slice(0, MAX_NAME) },
      ]),
    ),
  );
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState<"wa" | "plain" | null>(null);
  const [error, setError] = useState("");
  const dialogRef = useRef<HTMLDivElement>(null);

  const phone = order.customer_phone;
  const missing = brandIds.filter(
    (brand) => !pickup[brand]?.code.trim() || !pickup[brand]?.name.trim(),
  );
  const message = buildPickupMessage(order, pickup);

  const update = (brand: string, key: keyof PickupInfo, value: string) => {
    setPickup((current) => ({
      ...current,
      [brand]: { ...current[brand], [key]: value },
    }));
    setError("");
  };

  const requestClose = () => {
    if (busy) return;
    onClose();
  };
  const onEscape = useEffectEvent(requestClose);

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onEscape();
    };
    document.addEventListener("keydown", handleKey);

    return () => {
      document.removeEventListener("keydown", handleKey);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.();
    };
  }, []);

  async function complete(mode: "wa" | "plain") {
    setBusy(mode);
    setError("");
    const ok = await onComplete();

    // Jika berhasil, dialog ditutup oleh induknya.
    if (!ok) {
      setBusy(null);
      setError(
        mode === "wa"
          ? 'WhatsApp sudah dibuka, tapi status pesanan gagal diubah. Tekan "Tandai selesai tanpa WA" untuk mencoba lagi.'
          : "Status pesanan gagal diubah. Coba lagi.",
      );
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!phone || busy) return;

    setShowErrors(true);
    if (missing.length > 0) {
      setError("Isi nomor pesanan dan nama pesanan dari outlet dulu.");
      return;
    }

    // Dibuka langsung di event klik agar tidak diblokir sebagai pop-up.
    window.open(
      `https://wa.me/${phone}?text=${encodeURIComponent(message)}`,
      "_blank",
      "noopener,noreferrer",
    );
    complete("wa");
  }

  const titleId = `complete-order-title-${order.id}`;

  return (
    <div
      onClick={requestClose}
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 backdrop-blur-sm md:items-center md:p-6"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-[94dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-screen shadow-float outline-none md:max-h-[min(780px,92dvh)] md:max-w-lg md:rounded-[28px]"
      >
        {/* ===== HEADER ===== */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border-subtle px-4 py-3 md:px-5">
          <div className="min-w-0">
            <p className="truncate text-[11px] font-medium text-muted tabular-nums">
              #{order.id} · {order.customer_name}
              {phone ? ` · ${toLocalPhone(phone)}` : ""}
            </p>
            <h2
              id={titleId}
              className="text-base font-bold tracking-[-0.01em] text-ink"
            >
              Kirim info pengambilan
            </h2>
          </div>
          <button
            type="button"
            onClick={requestClose}
            disabled={busy !== null}
            className="grid size-10 shrink-0 place-items-center rounded-full bg-surface text-ink shadow-card transition hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-wait"
            aria-label="Tutup"
          >
            <X size={18} strokeWidth={2} />
          </button>
        </header>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4 md:px-5">
            <p className="text-xs leading-5 text-secondary">
              Isi data dari aplikasi outlet. Pesan WhatsApp ke pembeli dibuat
              otomatis, lalu pesanan ditandai selesai.
            </p>

            {!phone && (
              <p
                role="alert"
                className="rounded-2xl bg-amber-50 px-3 py-2.5 text-[11px] leading-4 text-amber-800"
              >
                Pesanan ini tidak punya nomor HP pembeli, jadi WhatsApp tidak
                bisa dikirim. Kamu tetap bisa menandainya selesai.
              </p>
            )}

            {brandIds.map((brand) => {
              const outlet = order.outlets?.[brand as BrandKey];
              const info = pickup[brand];
              const codeError = showErrors && !info.code.trim();
              const nameError = showErrors && !info.name.trim();

              return (
                <fieldset
                  key={brand}
                  className="rounded-[22px] bg-surface p-4 shadow-card"
                >
                  <legend className="sr-only">
                    Data pesanan {brandName(brand)}
                  </legend>
                  <p className="text-sm font-bold text-ink" aria-hidden="true">
                    {brandName(brand)}
                  </p>
                  {outlet?.name && (
                    <p className="mt-0.5 truncate text-[11px] text-muted">
                      {outlet.name}
                    </p>
                  )}

                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <PickupField
                      id={`pickup-code-${order.id}-${brand}`}
                      label="No. pesanan outlet"
                      value={info.code}
                      maxLength={MAX_CODE}
                      placeholder="Contoh: A-123"
                      error={codeError ? "Wajib diisi." : ""}
                      onChange={(value) => update(brand, "code", value)}
                    />
                    <PickupField
                      id={`pickup-name-${order.id}-${brand}`}
                      label="Nama pesanan"
                      value={info.name}
                      maxLength={MAX_NAME}
                      error={nameError ? "Wajib diisi." : ""}
                      onChange={(value) => update(brand, "name", value)}
                    />
                  </div>
                </fieldset>
              );
            })}

            {phone && (
              <details className="rounded-2xl bg-surface-alt px-3 py-2.5">
                <summary className="cursor-pointer text-xs font-semibold text-secondary">
                  Lihat pesan WhatsApp
                </summary>
                <pre className="mt-2 whitespace-pre-wrap break-words font-sans text-[11px] leading-4 text-ink">
                  {message}
                </pre>
              </details>
            )}
          </div>

          {/* ===== FOOTER ===== */}
          <footer className="shrink-0 space-y-2 border-t border-border-subtle bg-surface px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 md:px-5">
            {error && (
              <p role="alert" className="text-xs leading-5 text-red-600">
                {error}
              </p>
            )}

            {phone && (
              <button
                type="submit"
                disabled={busy !== null}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary text-sm font-bold text-on-primary shadow-primary transition hover:bg-primary-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-60"
              >
                {busy === "wa" ? (
                  <LoaderCircle size={17} className="animate-spin" />
                ) : (
                  <MessageCircle size={17} strokeWidth={2} />
                )}
                Kirim WA &amp; tandai selesai
              </button>
            )}

            <button
              type="button"
              onClick={() => complete("plain")}
              disabled={busy !== null}
              className={`flex w-full items-center justify-center gap-2 rounded-full text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-wait disabled:opacity-60 ${
                phone
                  ? "h-10 text-secondary hover:bg-surface-alt hover:text-ink"
                  : "h-12 bg-primary font-bold text-on-primary shadow-primary hover:bg-primary-dark"
              }`}
            >
              {busy === "plain" ? (
                <LoaderCircle size={16} className="animate-spin" />
              ) : (
                <PackageCheck size={16} strokeWidth={2} />
              )}
              {phone ? "Tandai selesai tanpa WA" : "Tandai selesai"}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}

function PickupField({
  id,
  label,
  value,
  maxLength,
  placeholder,
  error,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  maxLength: number;
  placeholder?: string;
  error: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="min-w-0">
      <label
        htmlFor={id}
        className="mb-1.5 block text-xs font-medium text-secondary"
      >
        {label}
      </label>
      <input
        id={id}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        autoComplete="off"
        onChange={(event) => onChange(event.target.value)}
        className={`h-11 w-full rounded-full border bg-surface px-4 text-sm font-semibold text-ink outline-none transition placeholder:font-normal placeholder:text-muted focus:ring-4 ${
          error
            ? "border-red-300 focus:border-red-400 focus:ring-red-100"
            : "border-border-subtle focus:border-primary focus:ring-primary/20"
        }`}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      {error && (
        <p id={`${id}-error`} className="mt-1 px-1 text-[11px] text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
