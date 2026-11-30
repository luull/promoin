"use client";

import { FormEvent, useState } from "react";
import { ExternalLink, LoaderCircle, MessageCircle } from "lucide-react";
import { AdminAuthError, adminUpdateAdminWhatsapp } from "../../lib/admin";
import { whatsappUrl } from "../../lib/contact";
import {
  DEFAULT_ADMIN_WHATSAPP,
  StoreSettings,
  clearStoreSettingsCache,
} from "../../lib/storeSettings";
import { isValidPhone, normalizePhone, toLocalPhone } from "../../utils/phone";

export function AdminWhatsappCard({
  token,
  settings,
  loading,
  onSaved,
  onSessionExpired,
}: {
  token: string;
  settings: StoreSettings | null;
  loading: boolean;
  onSaved: (settings: StoreSettings) => void;
  onSessionExpired: () => void;
}) {
  const savedPhone = settings?.admin_whatsapp ?? DEFAULT_ADMIN_WHATSAPP;

  const [draft, setDraft] = useState(toLocalPhone(savedPhone));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedNotice, setSavedNotice] = useState(false);

  const normalized = normalizePhone(draft);
  const valid = isValidPhone(draft);
  const dirty = valid && normalized !== savedPhone;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!valid) {
      setError("Isi nomor HP Indonesia yang aktif di WhatsApp, misalnya 0812xxxxxxxx.");
      return;
    }

    setSaving(true);
    setError("");
    setSavedNotice(false);

    try {
      const saved = await adminUpdateAdminWhatsapp(token, normalized);
      clearStoreSettingsCache();
      setDraft(toLocalPhone(saved.admin_whatsapp));
      setSavedNotice(true);
      onSaved(saved);
    } catch (saveError) {
      if (saveError instanceof AdminAuthError) {
        onSessionExpired();
        return;
      }
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Nomor gagal disimpan.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <article className="rounded-[24px] bg-surface p-4 shadow-card">
      <div className="flex items-center gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary-light text-primary-strong">
          <MessageCircle size={22} strokeWidth={1.8} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-bold text-ink">WhatsApp admin</h3>
          <p className="mt-0.5 text-[11px] text-muted">
            Untuk tombol Chat admin dan invoice pesanan.
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[10px] font-medium text-muted">Saat ini</p>
          {loading ? (
            <span className="mt-1 block h-5 w-24 animate-pulse rounded-full bg-surface-alt" />
          ) : (
            <a
              href={whatsappUrl(savedPhone)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-sm font-bold text-ink tabular-nums underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
              title="Buka chat WhatsApp untuk mengecek nomor"
            >
              {toLocalPhone(savedPhone)}
              <ExternalLink size={12} strokeWidth={2} aria-hidden="true" />
            </a>
          )}
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="mt-4 border-t border-dashed border-border-subtle pt-4"
        noValidate
      >
        <label
          htmlFor="admin-whatsapp"
          className="mb-2 block text-xs font-medium text-secondary"
        >
          Nomor baru
        </label>

        <div className="flex gap-2">
          <input
            id="admin-whatsapp"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value.replace(/[^\d+\-\s]/g, "").slice(0, 20));
              setError("");
              setSavedNotice(false);
            }}
            placeholder="0812xxxxxxxx"
            disabled={loading}
            className={`h-11 w-full flex-1 rounded-full border bg-surface px-4 text-sm font-semibold text-ink outline-none transition placeholder:font-normal placeholder:text-muted focus:ring-4 disabled:bg-surface-alt tabular-nums ${
              draft && !valid
                ? "border-red-300 focus:border-red-400 focus:ring-red-100"
                : "border-border-subtle focus:border-primary focus:ring-primary/20"
            }`}
            aria-invalid={Boolean(draft) && !valid}
            aria-describedby="admin-whatsapp-help"
          />

          <button
            type="submit"
            disabled={!dirty || saving || loading}
            className="flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-ink px-5 text-xs font-bold text-white transition hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-surface-alt disabled:text-muted"
          >
            {saving && <LoaderCircle size={14} className="animate-spin" />}
            Simpan
          </button>
        </div>

        <p
          id="admin-whatsapp-help"
          className={`mt-2 text-[11px] leading-4 tabular-nums ${
            draft && !valid ? "text-red-600" : "text-muted"
          }`}
        >
          {draft && !valid
            ? "Gunakan nomor HP Indonesia yang diawali 08, 62, atau +62."
            : valid
              ? `Disimpan sebagai ${normalized}. Pembeli yang checkout setelah ini akan mengirim invoice ke nomor ini.`
              : "Boleh ditulis 08..., 62..., atau +62...."}
        </p>

        {valid && dirty && (
          <a
            href={whatsappUrl(normalized, "Tes nomor admin Promoin.")}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-primary-strong hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
          >
            Tes dulu: buka chat ke {toLocalPhone(normalized)}
            <ExternalLink size={11} strokeWidth={2} aria-hidden="true" />
          </a>
        )}

        {error && (
          <p role="alert" className="mt-2 text-xs text-red-600">
            {error}
          </p>
        )}
        {savedNotice && !error && (
          <p role="status" className="mt-2 text-xs font-medium text-primary-strong">
            Nomor tersimpan. Dipakai untuk Chat admin dan invoice pesanan berikutnya.
          </p>
        )}
      </form>
    </article>
  );
}
