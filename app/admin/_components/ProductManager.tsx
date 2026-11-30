"use client";

import { useEffect, useState } from "react";
import {
  EyeOff,
  ImageOff,
  Info,
  PackageSearch,
  Pencil,
  Plus,
  Search,
  X,
} from "lucide-react";
import {
  AdminAuthError,
  AdminProduct,
  adminListProducts,
  adminSetProductActive,
} from "../../lib/admin";
import { BrandSettingsMap, applyBrandPrice } from "../../lib/brandSettings";
import { BrandKey, brands } from "../../types/products";
import { ProductEditor } from "./ProductEditor";
import { ToggleSwitch } from "./ToggleSwitch";
import { formatRupiah } from "./format";

type Filter = "all" | "promo" | "regular" | "inactive";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "Semua" },
  { id: "promo", label: "Promo" },
  { id: "regular", label: "Tanpa promo" },
  { id: "inactive", label: "Disembunyikan" },
];

function matchesFilter(product: AdminProduct, filter: Filter) {
  if (filter === "promo") return product.selling_price < product.original_price;
  if (filter === "regular")
    return product.selling_price >= product.original_price;
  if (filter === "inactive") return !product.is_active;
  return true;
}

/** Sama dengan urutan toko: display_order (kosong di belakang), lalu id. */
function sortProducts(rows: AdminProduct[]) {
  return [...rows].sort(
    (left, right) =>
      (left.display_order ?? Number.MAX_SAFE_INTEGER) -
        (right.display_order ?? Number.MAX_SAFE_INTEGER) || left.id - right.id,
  );
}

export function ProductManager({
  token,
  brandSettings,
  reloadKey,
  onSessionExpired,
}: {
  token: string;
  brandSettings: BrandSettingsMap;
  /** Naik setiap tombol muat ulang di header ditekan. */
  reloadKey: number;
  onSessionExpired: () => void;
}) {
  const [brand, setBrand] = useState<BrandKey>(brands[0].id as BrandKey);
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [loadedBrand, setLoadedBrand] = useState<BrandKey | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError("");

      try {
        const rows = await adminListProducts(brand);
        if (cancelled) return;
        setProducts(rows);
        setLoadedBrand(brand);
      } catch (loadError) {
        if (cancelled) return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Daftar produk gagal dimuat.",
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();

    return () => {
      cancelled = true;
    };
  }, [brand, reloadKey]);

  const brandInfo = brands.find((item) => item.id === brand) ?? brands[0];
  const setting = brandSettings[brand];
  const brandDiscount = setting?.discount_percent ?? null;
  const brandHidden = setting ? !setting.is_visible : false;

  const ready = loadedBrand === brand;
  const term = query.trim().toLowerCase();
  const visible = ready
    ? products.filter(
        (product) =>
          matchesFilter(product, filter) &&
          (!term ||
            product.name.toLowerCase().includes(term) ||
            (product.category ?? "").toLowerCase().includes(term)),
      )
    : [];
  const counts = Object.fromEntries(
    FILTERS.map((item) => [
      item.id,
      ready ? products.filter((p) => matchesFilter(p, item.id)).length : 0,
    ]),
  ) as Record<Filter, number>;
  const categories = [
    ...new Set(
      products
        .map((product) => product.category?.trim())
        .filter((category): category is string => Boolean(category)),
    ),
  ].sort((a, b) => a.localeCompare(b, "id"));
  const editing = products.find((product) => product.id === editingId);

  function replaceProduct(saved: AdminProduct) {
    setProducts((current) =>
      sortProducts(
        current.map((product) => (product.id === saved.id ? saved : product)),
      ),
    );
  }

  function addProduct(saved: AdminProduct) {
    setProducts((current) => sortProducts([...current, saved]));
    // Pastikan produk baru terlihat di daftar.
    setQuery("");
    setFilter("all");
  }

  function startCreate() {
    setNotice("");
    setError("");
    setEditingId(null);
    setCreating(true);
  }

  function selectBrand(next: BrandKey) {
    if (next === brand) return;
    setBrand(next);
    setNotice("");
    setError("");
    setEditingId(null);
    setCreating(false);
  }

  async function toggleActive(product: AdminProduct) {
    setTogglingId(product.id);
    setError("");
    setNotice("");

    try {
      const saved = await adminSetProductActive(
        token,
        product.id,
        !product.is_active,
      );
      replaceProduct(saved);
      setNotice(
        saved.is_active
          ? `${saved.name} tampil lagi di toko.`
          : `${saved.name} disembunyikan dari toko.`,
      );
    } catch (toggleError) {
      if (toggleError instanceof AdminAuthError) {
        onSessionExpired();
        return;
      }
      setError(
        toggleError instanceof Error
          ? toggleError.message
          : "Status produk gagal diubah.",
      );
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <section className="mt-5" aria-labelledby="admin-products-title">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2
            id="admin-products-title"
            className="text-base font-bold tracking-[-0.01em] text-ink"
          >
            Produk
          </h2>
          <p className="mt-0.5 text-xs leading-5 text-secondary">
            Tambah produk baru, atau ubah nama, gambar, harga, promo, dan status
            tampil produk. Perubahan langsung berlaku di toko.
          </p>
        </div>
        <button
          type="button"
          onClick={startCreate}
          disabled={!ready}
          className="flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-primary pl-3.5 pr-4 text-sm font-bold text-on-primary shadow-primary transition hover:bg-primary-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-screen disabled:cursor-not-allowed disabled:bg-surface-alt disabled:text-muted disabled:shadow-none"
        >
          <Plus size={17} strokeWidth={2.4} aria-hidden="true" />
          <span>
            Tambah<span className="hidden sm:inline"> produk</span>
          </span>
        </button>
      </div>

      {/* ===== BRAND ===== */}
      <div
        className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1"
        role="group"
        aria-label="Pilih brand"
      >
        {brands.map((item) => {
          const active = item.id === brand;
          const hidden = brandSettings[item.id]?.is_visible === false;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => selectBrand(item.id as BrandKey)}
              aria-pressed={active}
              className={`flex h-11 shrink-0 items-center gap-2 rounded-full pl-1.5 pr-4 text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-screen ${
                active
                  ? "bg-ink font-bold text-white"
                  : "bg-surface font-medium text-secondary shadow-card hover:text-ink"
              }`}
            >
              <span className="grid size-8 place-items-center rounded-full bg-white p-1">
                <img
                  src={item.logo}
                  alt=""
                  className={`max-h-full w-full object-contain ${hidden ? "grayscale" : ""}`}
                />
              </span>
              {item.name}
              {hidden && (
                <>
                  <EyeOff size={13} strokeWidth={2} aria-hidden="true" />
                  <span className="sr-only">(disembunyikan dari toko)</span>
                </>
              )}
            </button>
          );
        })}
      </div>

      {(brandHidden || brandDiscount !== null) && (
        <p className="mt-3 flex gap-2 rounded-2xl bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-800">
          <Info size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            {brandHidden &&
              `${brandInfo.name} sedang disembunyikan dari toko, jadi produknya tidak tampil meskipun aktif. `}
            {brandDiscount !== null &&
              (brandDiscount === 0
                ? `Pengaturan brand "Tanpa diskon" aktif: toko memakai harga normal, harga promo per produk diabaikan. `
                : `Diskon brand ${brandDiscount}% aktif: harga di toko dihitung dari harga normal, harga promo per produk diabaikan. `)}
            Ubah di tab Pengaturan.
          </span>
        </p>
      )}

      {/* ===== SEARCH + FILTER ===== */}
      <div className="mt-4 flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative md:w-80">
          <Search
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted"
            size={17}
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={`Cari produk ${brandInfo.name}`}
            className="h-11 w-full rounded-full border border-border-subtle bg-surface pl-11 pr-11 text-sm text-ink shadow-card outline-none transition placeholder:text-muted focus:border-primary focus:ring-4 focus:ring-primary/20 [&::-webkit-search-cancel-button]:hidden"
            aria-label="Cari produk"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-surface-alt text-secondary transition hover:bg-ink hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              aria-label="Hapus pencarian"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div
          className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0"
          role="group"
          aria-label="Filter produk"
        >
          {FILTERS.map((item) => {
            const active = filter === item.id;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                aria-pressed={active}
                className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full pl-3.5 pr-1.5 text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-screen ${
                  active
                    ? "bg-primary font-bold text-on-primary shadow-primary"
                    : "bg-surface-alt font-medium text-secondary hover:bg-[#e8e8e8] hover:text-ink"
                }`}
              >
                {item.label}
                <span
                  className={`grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-[10px] font-bold tabular-nums ${
                    active ? "bg-white/40" : "bg-surface text-muted"
                  }`}
                >
                  {counts[item.id]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-2xl bg-red-50 px-4 py-3 text-xs leading-5 text-red-600"
        >
          {error}
        </p>
      )}
      <p
        role="status"
        className={`text-xs font-medium text-primary-strong ${notice ? "mt-3" : "sr-only"}`}
      >
        {notice}
      </p>

      {/* ===== LIST ===== */}
      <div className="mt-4">
        {!ready && loading && (
          <div
            className="grid gap-3 md:grid-cols-2 xl:grid-cols-3"
            aria-hidden="true"
          >
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-[104px] animate-pulse rounded-[22px] bg-surface shadow-card"
              />
            ))}
          </div>
        )}

        {ready && visible.length === 0 && (
          <div className="flex min-h-48 flex-col items-center justify-center rounded-[24px] bg-surface p-6 text-center shadow-card">
            <span className="grid size-12 place-items-center rounded-full bg-primary-light text-primary-strong">
              <PackageSearch size={22} strokeWidth={1.8} />
            </span>
            <p className="mt-3 text-sm font-semibold text-ink">
              {products.length === 0
                ? `Belum ada produk ${brandInfo.name}`
                : "Tidak ada produk yang cocok"}
            </p>
            {products.length > 0 ? (
              <p className="mt-1 text-xs text-muted">
                Coba kata kunci atau filter lain.
              </p>
            ) : (
              <button
                type="button"
                onClick={startCreate}
                className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-xs font-semibold text-white transition hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
              >
                <Plus size={15} strokeWidth={2.4} aria-hidden="true" />
                Tambah produk pertama
              </button>
            )}
          </div>
        )}

        {visible.length > 0 && (
          <>
            <p className="mb-2 text-[11px] font-medium text-muted tabular-nums">
              {visible.length} dari {products.length} produk
            </p>
            <ul
              className={`grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3 ${
                loading ? "opacity-60" : ""
              }`}
            >
              {visible.map((product) => (
                <ProductRow
                  key={product.id}
                  product={product}
                  brandDiscount={brandDiscount}
                  toggling={togglingId === product.id}
                  disabled={togglingId !== null}
                  onEdit={() => {
                    setNotice("");
                    setEditingId(product.id);
                  }}
                  onToggle={() => toggleActive(product)}
                />
              ))}
            </ul>
          </>
        )}
      </div>

      {creating && (
        <ProductEditor
          key={`new-${brand}`}
          token={token}
          product={null}
          brand={brand}
          brandName={brandInfo.name}
          brandDiscount={brandDiscount}
          categories={categories}
          onClose={() => setCreating(false)}
          onSaved={(saved) => {
            addProduct(saved);
            setCreating(false);
            setNotice(
              saved.is_active
                ? `${saved.name} ditambahkan dan langsung tampil di toko.`
                : `${saved.name} ditambahkan (disembunyikan dari toko).`,
            );
          }}
          onSessionExpired={onSessionExpired}
        />
      )}

      {editing && (
        <ProductEditor
          key={editing.id}
          token={token}
          product={editing}
          brand={brand}
          brandName={brandInfo.name}
          brandDiscount={brandDiscount}
          categories={categories}
          onClose={() => setEditingId(null)}
          onSaved={(saved) => {
            replaceProduct(saved);
            setEditingId(null);
            setNotice(`Perubahan ${saved.name} tersimpan.`);
          }}
          onSessionExpired={onSessionExpired}
        />
      )}
    </section>
  );
}

function ProductRow({
  product,
  brandDiscount,
  toggling,
  disabled,
  onEdit,
  onToggle,
}: {
  product: AdminProduct;
  brandDiscount: number | null;
  toggling: boolean;
  disabled: boolean;
  onEdit: () => void;
  onToggle: () => void;
}) {
  const [brokenImage, setBrokenImage] = useState(false);
  const original = product.original_price;
  const selling = product.selling_price;
  const promo = selling < original;
  const percent = promo ? Math.round(((original - selling) / original) * 100) : 0;
  const storePrice = applyBrandPrice({ original, selling }, brandDiscount)
    .selling;
  const inactive = !product.is_active;

  return (
    <li className="flex items-center gap-2 rounded-[22px] bg-surface p-2.5 shadow-card">
      <button
        type="button"
        onClick={onEdit}
        className="group flex min-w-0 flex-1 items-center gap-3 rounded-2xl p-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        aria-label={`Edit ${product.name}`}
      >
        <span
          className={`relative grid size-[76px] shrink-0 place-items-center overflow-hidden rounded-2xl bg-surface-alt text-muted ${
            inactive ? "opacity-50 grayscale" : ""
          }`}
        >
          {product.image_url && !brokenImage ? (
            <img
              src={product.image_url}
              alt=""
              loading="lazy"
              onError={() => setBrokenImage(true)}
              className="size-full object-cover"
            />
          ) : (
            <ImageOff size={18} strokeWidth={1.8} aria-hidden="true" />
          )}
          {promo && (
            <span className="absolute left-1 top-1 rounded-full bg-ink px-1.5 py-0.5 text-[9px] font-bold text-white tabular-nums">
              -{percent}%
            </span>
          )}
        </span>

        <span className="min-w-0 flex-1">
          <span className="block truncate text-[11px] text-muted">
            {product.category || "Tanpa kategori"}
            {product.display_order !== null && (
              <span className="tabular-nums"> · urutan {product.display_order}</span>
            )}
          </span>
          <span
            className={`mt-0.5 line-clamp-2 text-[13px] font-semibold leading-[18px] ${
              inactive ? "text-secondary" : "text-ink"
            }`}
          >
            {product.name}
          </span>
          <span className="mt-1 flex flex-wrap items-baseline gap-x-1.5 tabular-nums">
            <span className="text-sm font-bold text-ink">
              {formatRupiah(selling)}
            </span>
            {promo && (
              <span className="text-[11px] text-muted line-through">
                {formatRupiah(original)}
              </span>
            )}
          </span>
          {selling > original && (
            <span className="mt-0.5 block text-[11px] font-medium text-red-600">
              Harga promo di atas harga normal
            </span>
          )}
          {brandDiscount !== null && (
            <span className="mt-0.5 block text-[11px] text-amber-700 tabular-nums">
              Di toko {formatRupiah(storePrice)}
            </span>
          )}
        </span>

        <Pencil
          size={15}
          strokeWidth={2}
          className="shrink-0 text-muted transition group-hover:text-ink"
          aria-hidden="true"
        />
      </button>

      <div className="flex w-16 shrink-0 flex-col items-center gap-1 border-l border-border-subtle pl-2">
        <ToggleSwitch
          checked={product.is_active}
          label={`Tampilkan ${product.name} di toko`}
          busy={toggling}
          disabled={disabled}
          onChange={onToggle}
        />
        <span
          className={`text-[10px] font-medium ${inactive ? "text-muted" : "text-primary-strong"}`}
          aria-hidden="true"
        >
          {inactive ? "Sembunyi" : "Tampil"}
        </span>
      </div>
    </li>
  );
}
