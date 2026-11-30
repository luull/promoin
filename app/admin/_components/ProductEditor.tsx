"use client";

import { FormEvent, useEffect, useEffectEvent, useRef, useState } from "react";
import { ImageOff, Info, Layers, LoaderCircle, X } from "lucide-react";
import {
  AdminAuthError,
  AdminProduct,
  AdminProductInput,
  adminCreateProduct,
  adminListProductOptions,
  adminSaveProductOptions,
  adminUpdateProduct,
} from "../../lib/admin";
import { BrandKey } from "../../types/products";
import { applyBrandPrice } from "../../lib/brandSettings";
import {
  OptionsState,
  ProductOptionsEditor,
  isOptionsDirty,
  toOptionDrafts,
  toOptionsInput,
  validateOptionDrafts,
} from "./ProductOptionsEditor";
import { ToggleSwitch } from "./ToggleSwitch";
import { formatRupiah } from "./format";

const PROMO_PRESETS = [10, 20, 30, 40, 50];

/** Batas di bawah harus sama dengan admin_update_product/admin_create_product di supabase/admin.sql. */
const LIMITS = {
  name: 120,
  description: 1000,
  category: 60,
  imageUrl: 1000,
  price: 10_000_000,
  order: 100_000,
};

type Draft = {
  name: string;
  category: string;
  description: string;
  image_url: string;
  original_price: string;
  selling_price: string;
  display_order: string;
  is_active: boolean;
};

type DraftErrors = Partial<Record<keyof Draft, string>>;

const EMPTY_DRAFT: Draft = {
  name: "",
  category: "",
  description: "",
  image_url: "",
  original_price: "",
  selling_price: "",
  display_order: "",
  is_active: true,
};

function toDraft(product: AdminProduct | null): Draft {
  if (!product) return EMPTY_DRAFT;

  return {
    name: product.name,
    category: product.category ?? "",
    description: product.description ?? "",
    image_url: product.image_url ?? "",
    original_price: String(product.original_price),
    selling_price: String(product.selling_price),
    display_order:
      product.display_order === null ? "" : String(product.display_order),
    is_active: product.is_active,
  };
}

function isHttpsUrl(value: string) {
  return /^https:\/\/\S+$/.test(value);
}

/**
 * Aturan harus sama dengan admin_update_product dan admin_create_product
 * di supabase/admin.sql.
 */
function validateProductDraft(draft: Draft): {
  input: AdminProductInput | null;
  errors: DraftErrors;
} {
  const errors: DraftErrors = {};
  const name = draft.name.trim();
  const category = draft.category.trim();
  const description = draft.description.trim();
  const imageUrl = draft.image_url.trim();
  const original = Number(draft.original_price);
  const selling = Number(draft.selling_price);
  const order = draft.display_order === "" ? null : Number(draft.display_order);

  if (!name) errors.name = "Nama produk wajib diisi.";
  else if (name.length > LIMITS.name)
    errors.name = `Maksimal ${LIMITS.name} karakter.`;

  if (category.length > LIMITS.category)
    errors.category = `Maksimal ${LIMITS.category} karakter.`;

  if (description.length > LIMITS.description)
    errors.description = `Maksimal ${LIMITS.description} karakter.`;

  if (!imageUrl) errors.image_url = "URL gambar wajib diisi.";
  else if (!isHttpsUrl(imageUrl) || imageUrl.length > LIMITS.imageUrl)
    errors.image_url = "URL gambar harus diawali https:// tanpa spasi.";

  if (!draft.original_price || original < 1)
    errors.original_price = "Isi harga normal.";
  else if (original > LIMITS.price)
    errors.original_price = `Maksimal ${formatRupiah(LIMITS.price)}.`;

  if (!draft.selling_price || selling < 1)
    errors.selling_price = "Isi harga promo.";
  else if (!errors.original_price && selling > original)
    errors.selling_price = "Tidak boleh lebih tinggi dari harga normal.";

  if (order !== null && order > LIMITS.order)
    errors.display_order = `Maksimal ${LIMITS.order}.`;

  if (Object.keys(errors).length > 0) return { input: null, errors };

  return {
    input: {
      name,
      category,
      description,
      image_url: imageUrl,
      original_price: original,
      selling_price: selling,
      is_active: draft.is_active,
      display_order: order,
    },
    errors,
  };
}

function digitsOnly(value: string, maxLength: number) {
  return value.replace(/[^\d]/g, "").slice(0, maxLength);
}

/** extra berisi padding dan ketebalan huruf agar tidak bentrok dengan kelas bawaan. */
const inputClass = (invalid: boolean, extra = "px-4 font-medium") =>
  `h-11 w-full rounded-full border bg-surface text-sm text-ink outline-none transition placeholder:font-normal placeholder:text-muted focus:ring-4 ${extra} ${
    invalid
      ? "border-red-300 focus:border-red-400 focus:ring-red-100"
      : "border-border-subtle focus:border-primary focus:ring-primary/20"
  }`;

export function ProductEditor({
  token,
  product,
  brand,
  brandName,
  brandDiscount,
  categories,
  onClose,
  onSaved,
  onSessionExpired,
}: {
  token: string;
  /** null = tambah produk baru ke brand ini. */
  product: AdminProduct | null;
  brand: BrandKey;
  brandName: string;
  /** discount_percent dari brand_settings. null = harga promo produk dipakai. */
  brandDiscount: number | null;
  /** Kategori yang sudah ada di brand ini, untuk saran isian. */
  categories: string[];
  onClose: () => void;
  onSaved: (product: AdminProduct) => void;
  onSessionExpired: () => void;
}) {
  const [initial] = useState(() => toDraft(product));
  const [draft, setDraft] = useState<Draft>(initial);
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [brokenImage, setBrokenImage] = useState("");
  const dialogRef = useRef<HTMLDivElement>(null);

  // ===== Pilihan menu (hanya produk yang sudah ada) =====
  // Dimuat untuk semua produk, bukan hanya has_options = true, karena toko
  // menampilkan pilihan apa pun nilai has_options-nya.
  const productCode = product?.product_id ?? "";
  const [optionsRequest, setOptionsRequest] = useState(0);
  const [optionsState, setOptionsState] = useState<OptionsState>({
    status: "loading",
  });

  useEffect(() => {
    if (!productCode) return;
    let cancelled = false;

    adminListProductOptions(productCode)
      .then((options) => {
        if (cancelled) return;
        const drafts = toOptionDrafts(options);
        setOptionsState({ status: "ready", original: drafts, draft: drafts });
      })
      .catch((loadError) => {
        if (cancelled) return;
        setOptionsState({
          status: "error",
          message:
            loadError instanceof Error
              ? loadError.message
              : "Pilihan produk gagal dimuat.",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [productCode, optionsRequest]);

  const isNew = product === null;
  const { input, errors } = validateProductDraft(draft);
  const visibleErrors: DraftErrors = showErrors ? errors : {};
  const productDirty = (Object.keys(draft) as (keyof Draft)[]).some(
    (key) => draft[key] !== initial[key],
  );
  const optionsDirty = isOptionsDirty(optionsState);
  const optionErrors =
    optionsState.status === "ready"
      ? validateOptionDrafts(optionsState.draft)
      : {};
  const dirty = productDirty || optionsDirty;
  const priceChanged =
    !isNew &&
    (draft.original_price !== initial.original_price ||
      draft.selling_price !== initial.selling_price);

  const original = Number(draft.original_price) || 0;
  const selling = Number(draft.selling_price) || 0;
  const promoPercent =
    original > 0 && selling > 0 && selling < original
      ? Math.round(((original - selling) / original) * 100)
      : 0;
  const storePrice = applyBrandPrice({ original, selling }, brandDiscount)
    .selling;
  const imageUrl = draft.image_url.trim();
  const canPreview = isHttpsUrl(imageUrl) && brokenImage !== imageUrl;

  const update = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setError("");
  };

  const requestClose = () => {
    if (saving) return;
    if (
      dirty &&
      !window.confirm(
        isNew
          ? "Produk baru belum disimpan. Tutup dan buang isian?"
          : "Perubahan belum disimpan. Tutup tanpa menyimpan?",
      )
    ) {
      return;
    }
    onClose();
  };

  // Listener Escape cukup dipasang sekali tetapi tetap membaca state terbaru.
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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setShowErrors(true);

    if (!input || Object.keys(optionErrors).length > 0) {
      setError("Periksa lagi isian yang ditandai merah.");
      return;
    }

    setSaving(true);
    setError("");

    try {
      if (isNew) {
        onSaved(await adminCreateProduct(token, brand, input));
        return;
      }

      let saved = product;
      if (productDirty) {
        saved = await adminUpdateProduct(token, product.id, input);
      }
      if (optionsDirty && optionsState.status === "ready") {
        // Mengembalikan has_options terbaru, jadi dipakai sebagai hasil akhir.
        const result = await adminSaveProductOptions(
          token,
          product.id,
          toOptionsInput(optionsState.draft),
        );
        saved = result.product;
      }
      onSaved(saved);
    } catch (saveError) {
      if (saveError instanceof AdminAuthError) {
        onSessionExpired();
        return;
      }
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Produk gagal disimpan.",
      );
      setSaving(false);
    }
  }

  const titleId = `product-editor-title-${product?.id ?? "new"}`;

  return (
    <div
      onClick={() => requestClose()}
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 backdrop-blur-sm md:items-center md:p-6"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-[94dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-screen shadow-float outline-none md:max-h-[min(860px,92dvh)] md:max-w-2xl md:rounded-[28px]"
      >
        {/* ===== HEADER ===== */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border-subtle px-4 py-3 md:px-6">
          <div className="min-w-0">
            <p className="truncate text-[11px] font-medium text-muted tabular-nums">
              {isNew ? `${brandName} · Produk baru` : `${brandName} · ID ${product.id}`}
            </p>
            <h2
              id={titleId}
              className="truncate text-base font-bold tracking-[-0.01em] text-ink"
            >
              {isNew ? "Tambah produk" : "Edit produk"}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => requestClose()}
            disabled={saving}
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
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4 md:px-6">
            {/* ===== GAMBAR ===== */}
            <div className="flex gap-3">
              <div className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-2xl bg-surface-alt text-muted">
                {canPreview ? (
                  // URL gambar bebas dari berbagai domain, jadi tidak lewat next/image.
                  <img
                    src={imageUrl}
                    alt=""
                    onError={() => setBrokenImage(imageUrl)}
                    className="size-full object-cover"
                  />
                ) : (
                  <ImageOff size={22} strokeWidth={1.8} aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <FieldLabel htmlFor="product-image">URL gambar</FieldLabel>
                <input
                  id="product-image"
                  type="url"
                  inputMode="url"
                  value={draft.image_url}
                  onChange={(event) => update("image_url", event.target.value)}
                  placeholder="https://..."
                  className={inputClass(Boolean(visibleErrors.image_url))}
                  aria-invalid={Boolean(visibleErrors.image_url)}
                  aria-describedby="product-image-help"
                />
                <FieldHelp
                  id="product-image-help"
                  error={visibleErrors.image_url}
                  hint={
                    brokenImage === imageUrl && imageUrl
                      ? "Gambar tidak bisa dimuat. Periksa lagi URL-nya."
                      : "Tempel link gambar produk."
                  }
                />
              </div>
            </div>

            {/* ===== NAMA & KATEGORI ===== */}
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <FieldLabel htmlFor="product-name">Nama produk</FieldLabel>
                <input
                  id="product-name"
                  value={draft.name}
                  onChange={(event) => update("name", event.target.value)}
                  maxLength={LIMITS.name}
                  className={inputClass(Boolean(visibleErrors.name))}
                  aria-invalid={Boolean(visibleErrors.name)}
                  aria-describedby="product-name-help"
                />
                <FieldHelp id="product-name-help" error={visibleErrors.name} />
              </div>

              <div>
                <FieldLabel htmlFor="product-category">Kategori</FieldLabel>
                <input
                  id="product-category"
                  list="product-category-options"
                  value={draft.category}
                  onChange={(event) => update("category", event.target.value)}
                  maxLength={LIMITS.category}
                  placeholder="Tanpa kategori"
                  className={inputClass(Boolean(visibleErrors.category))}
                  aria-invalid={Boolean(visibleErrors.category)}
                  aria-describedby="product-category-help"
                />
                <datalist id="product-category-options">
                  {categories.map((category) => (
                    <option key={category} value={category} />
                  ))}
                </datalist>
                <FieldHelp
                  id="product-category-help"
                  error={visibleErrors.category}
                  hint="Pilih kategori yang ada atau ketik baru."
                />
              </div>
            </div>

            {/* ===== DESKRIPSI ===== */}
            <div>
              <div className="flex items-baseline justify-between gap-3">
                <FieldLabel htmlFor="product-description">Deskripsi</FieldLabel>
                <span className="text-[11px] text-muted tabular-nums">
                  {draft.description.trim().length}/{LIMITS.description}
                </span>
              </div>
              <textarea
                id="product-description"
                rows={3}
                value={draft.description}
                onChange={(event) => update("description", event.target.value)}
                maxLength={LIMITS.description}
                className={`w-full resize-y rounded-2xl border bg-surface px-4 py-3 text-sm leading-5 text-ink outline-none transition placeholder:text-muted focus:ring-4 ${
                  visibleErrors.description
                    ? "border-red-300 focus:border-red-400 focus:ring-red-100"
                    : "border-border-subtle focus:border-primary focus:ring-primary/20"
                }`}
                aria-invalid={Boolean(visibleErrors.description)}
                aria-describedby="product-description-help"
              />
              <FieldHelp
                id="product-description-help"
                error={visibleErrors.description}
              />
            </div>

            {/* ===== HARGA & PROMO ===== */}
            <fieldset className="rounded-[22px] bg-surface p-4 shadow-card">
              <legend className="sr-only">Harga dan promo</legend>
              <p className="text-sm font-bold text-ink" aria-hidden="true">
                Harga &amp; promo
              </p>

              <div className="mt-3 grid grid-cols-2 gap-3">
                <PriceInput
                  id="product-original-price"
                  label="Harga normal"
                  value={draft.original_price}
                  error={visibleErrors.original_price}
                  onChange={(value) => update("original_price", value)}
                />
                <PriceInput
                  id="product-selling-price"
                  label="Harga promo"
                  value={draft.selling_price}
                  error={visibleErrors.selling_price}
                  onChange={(value) => update("selling_price", value)}
                />
              </div>

              <div
                className="mt-3 flex flex-wrap gap-1.5"
                role="group"
                aria-label="Atur harga promo dari harga normal"
              >
                <PresetButton
                  label="Tanpa promo"
                  active={original > 0 && selling === original}
                  disabled={original < 1}
                  onClick={() => update("selling_price", String(original))}
                />
                {PROMO_PRESETS.map((percent) => {
                  const value = applyBrandPrice(
                    { original, selling: original },
                    percent,
                  ).selling;

                  return (
                    <PresetButton
                      key={percent}
                      label={`-${percent}%`}
                      active={original > 0 && selling === value}
                      disabled={original < 1 || value < 1}
                      onClick={() => update("selling_price", String(value))}
                    />
                  );
                })}
              </div>

              <p className="mt-2.5 text-[11px] leading-4 text-muted tabular-nums">
                {promoPercent > 0
                  ? `Promo -${promoPercent}%, pembeli hemat ${formatRupiah(original - selling)}.`
                  : "Tanpa promo: harga promo sama dengan harga normal."}{" "}
                Tombol persen membulatkan harga ke Rp 500.
              </p>

              {brandDiscount !== null && (
                <p className="mt-3 flex gap-2 rounded-2xl bg-amber-50 px-3 py-2.5 text-[11px] leading-4 text-amber-800">
                  <Info size={14} className="mt-px shrink-0" aria-hidden="true" />
                  <span>
                    {brandDiscount === 0
                      ? `Pengaturan brand ${brandName} "Tanpa diskon" sedang aktif`
                      : `Diskon brand ${brandName} ${brandDiscount}% sedang aktif`}
                    , jadi harga di toko{" "}
                    <strong className="tabular-nums">
                      {formatRupiah(storePrice)}
                    </strong>{" "}
                    dihitung dari harga normal. Harga promo di atas baru dipakai
                    kalau diskon brand dikosongkan di tab Pengaturan.
                  </span>
                </p>
              )}

              {priceChanged && (
                <p className="mt-2 text-[11px] leading-4 text-secondary">
                  Pembeli yang sudah menaruh menu ini di keranjang akan diminta
                  menambahkannya ulang agar harganya terbaru.
                </p>
              )}
            </fieldset>

            {/* ===== TAMPIL & URUTAN ===== */}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="flex items-center justify-between gap-3 rounded-[22px] bg-surface p-4 shadow-card">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-ink">Tampil di toko</p>
                  <p className="mt-0.5 text-[11px] leading-4 text-muted">
                    {draft.is_active
                      ? "Pembeli bisa melihat dan memesan."
                      : "Disembunyikan dan tidak bisa dipesan."}
                  </p>
                </div>
                <ToggleSwitch
                  checked={draft.is_active}
                  label="Tampilkan produk di toko"
                  onChange={() => update("is_active", !draft.is_active)}
                />
              </div>

              <div>
                <FieldLabel htmlFor="product-order">Urutan tampil</FieldLabel>
                <input
                  id="product-order"
                  inputMode="numeric"
                  value={draft.display_order}
                  onChange={(event) =>
                    update("display_order", digitsOnly(event.target.value, 6))
                  }
                  placeholder="Bawaan"
                  className={inputClass(
                    Boolean(visibleErrors.display_order),
                    "px-4 font-semibold tabular-nums",
                  )}
                  aria-invalid={Boolean(visibleErrors.display_order)}
                  aria-describedby="product-order-help"
                />
                <FieldHelp
                  id="product-order-help"
                  error={visibleErrors.display_order}
                  hint="Angka kecil tampil lebih dulu. Kosongkan untuk urutan bawaan."
                />
              </div>
            </div>

            {isNew && (
              <p className="flex gap-2 rounded-2xl bg-surface-alt px-3 py-2.5 text-[11px] leading-4 text-secondary">
                <Layers size={14} className="mt-px shrink-0" aria-hidden="true" />
                Produk baru dibuat tanpa pilihan varian (ukuran, gula,
                topping). Pembeli langsung memesan dengan harga di atas.
              </p>
            )}

            {/* ===== PILIHAN MENU (ukuran, gula, topping, ...) ===== */}
            {!isNew && (
              <ProductOptionsEditor
                state={optionsState}
                showErrors={showErrors}
                disabled={saving}
                onChange={(next) => {
                  setOptionsState((current) =>
                    current.status === "ready"
                      ? { ...current, draft: next }
                      : current,
                  );
                  setError("");
                }}
                onRetry={() => {
                  setOptionsState({ status: "loading" });
                  setOptionsRequest((value) => value + 1);
                }}
              />
            )}
          </div>

          {/* ===== FOOTER ===== */}
          <footer className="shrink-0 border-t border-border-subtle bg-surface px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 md:px-6">
            {error && (
              <p role="alert" className="mb-2 text-xs text-red-600">
                {error}
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => requestClose()}
                disabled={saving}
                className="h-12 flex-1 rounded-full bg-surface-alt text-sm font-semibold text-ink transition hover:bg-[#e8e8e8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-wait md:flex-none md:px-6"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={!dirty || saving}
                className="flex h-12 flex-[2] items-center justify-center gap-2 rounded-full bg-primary text-sm font-bold text-on-primary shadow-primary transition hover:bg-primary-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-surface-alt disabled:text-muted disabled:shadow-none md:ml-auto md:flex-none md:px-8"
              >
                {saving && <LoaderCircle size={16} className="animate-spin" />}
                {isNew ? "Tambah produk" : "Simpan perubahan"}
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  );
}

function FieldLabel({
  htmlFor,
  children,
}: {
  htmlFor: string;
  children: React.ReactNode;
}) {
  return (
    <label
      htmlFor={htmlFor}
      className="mb-1.5 block text-xs font-medium text-secondary"
    >
      {children}
    </label>
  );
}

function FieldHelp({
  id,
  error,
  hint,
}: {
  id: string;
  error?: string;
  hint?: string;
}) {
  if (!error && !hint) return null;

  return (
    <p
      id={id}
      className={`mt-1.5 px-1 text-[11px] leading-4 ${
        error ? "text-red-600" : "text-muted"
      }`}
    >
      {error ?? hint}
    </p>
  );
}

function PriceInput({
  id,
  label,
  value,
  error,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="min-w-0">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="relative">
        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted">
          Rp
        </span>
        <input
          id={id}
          inputMode="numeric"
          value={value}
          onChange={(event) => onChange(digitsOnly(event.target.value, 8))}
          className={inputClass(
            Boolean(error),
            "pl-11 pr-4 font-semibold tabular-nums",
          )}
          aria-invalid={Boolean(error)}
          aria-describedby={`${id}-help`}
        />
      </div>
      <FieldHelp
        id={`${id}-help`}
        error={error}
        hint={value ? formatRupiah(Number(value)) : undefined}
      />
    </div>
  );
}

function PresetButton({
  label,
  active,
  disabled,
  onClick,
}: {
  label: string;
  active: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={`h-8 shrink-0 rounded-full px-3 text-[11px] font-semibold transition tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50 ${
        active
          ? "bg-primary text-on-primary"
          : "bg-surface-alt text-secondary hover:bg-[#e8e8e8]"
      }`}
    >
      {label}
    </button>
  );
}
