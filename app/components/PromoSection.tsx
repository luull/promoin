"use client";

import { ReactNode, useMemo, useState } from "react";
import {
  ArrowRight,
  ChevronDown,
  Citrus,
  Coffee,
  Cookie,
  Croissant,
  CupSoda,
  GlassWater,
  Leaf,
  MapPin,
  Milk,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Sprout,
  TicketPercent,
  Trophy,
} from "lucide-react";
import { BrandKey, Product, brands } from "../types/products";
import {
  PromoIndex,
  PromoQuery,
  PromoResult,
  PromoTag,
  buildPromoQuery,
  countPromoOutlets,
  emptyPromoQuery,
  findPromos,
  formatShortRupiah,
} from "../lib/promoFinder";
import { PromoIndexStatus } from "../lib/usePromoIndex";
import { ProductModal } from "./ProductModal";

// ============================================================
// PILIHAN FILTER
// ============================================================

const TAG_OPTIONS: { tag: PromoTag | null; label: string; icon: ReactNode }[] = [
  { tag: null, label: "Semua", icon: <Sparkles size={20} strokeWidth={1.8} /> },
  { tag: "coffee", label: "Kopi", icon: <Coffee size={20} strokeWidth={1.8} /> },
  { tag: "non-coffee", label: "Non-kopi", icon: <CupSoda size={20} strokeWidth={1.8} /> },
  { tag: "tea", label: "Teh", icon: <Leaf size={20} strokeWidth={1.8} /> },
  { tag: "matcha", label: "Matcha", icon: <Sprout size={20} strokeWidth={1.8} /> },
  { tag: "blended", label: "Frappe", icon: <GlassWater size={20} strokeWidth={1.8} /> },
  { tag: "fruity", label: "Buah", icon: <Citrus size={20} strokeWidth={1.8} /> },
  { tag: "chocolate", label: "Cokelat", icon: <Cookie size={20} strokeWidth={1.8} /> },
  { tag: "food", label: "Makanan", icon: <Croissant size={20} strokeWidth={1.8} /> },
  { tag: "1l", label: "1 Liter", icon: <Milk size={20} strokeWidth={1.8} /> },
];

const PRICE_OPTIONS = [10000, 15000, 20000, 30000];

// Kota/area utama. Hanya yang punya outlet brand aktif yang ditampilkan.
const LOCATION_OPTIONS = [
  "jakarta selatan",
  "jakarta pusat",
  "jakarta barat",
  "jakarta timur",
  "jakarta utara",
  "tangerang selatan",
  "tangerang",
  "bekasi",
  "cikarang",
  "depok",
  "bogor",
  "cibubur",
];

const brandById = new Map(brands.map((brand) => [brand.id, brand]));

function rupiah(value: number) {
  return `Rp ${value.toLocaleString("id-ID")}`;
}

function titleCase(value: string) {
  return value.replace(/(^|\s)([a-z])/g, (_, space, char) => space + char.toUpperCase());
}

// ============================================================
// KARTU-KARTU
// ============================================================

function BrandTag({ brand, tone = "dark" }: { brand: string; tone?: "dark" | "light" }) {
  const info = brandById.get(brand);
  if (!info) return null;

  return (
    <span
      className={`inline-flex min-w-0 items-center gap-1.5 text-[11px] font-medium ${
        tone === "light" ? "text-white/70" : "text-secondary"
      }`}
    >
      <span
        className={`grid h-5 w-7 shrink-0 place-items-center rounded-md p-0.5 ${
          tone === "light" ? "bg-white" : "bg-surface-alt"
        }`}
      >
        <img src={info.logo} alt="" className="max-h-full w-full object-contain" />
      </span>
      <span className="truncate">{info.name}</span>
    </span>
  );
}

/** Kartu besar untuk promo nomor satu (gaya hero banner STYLE.md 5.2). */
function SpotlightCard({
  result,
  locationName,
  onSelect,
}: {
  result: PromoResult;
  locationName: string | null;
  onSelect: (product: Product) => void;
}) {
  const { product } = result;

  return (
    <button
      type="button"
      onClick={() => onSelect(product)}
      className="group relative flex h-full w-full overflow-hidden rounded-[20px] bg-ink text-left text-white shadow-float focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-screen"
      aria-label={`Promo paling worth it: ${product.name}`}
    >
      <span
        className="absolute -right-16 -top-20 size-56 rounded-full border-[28px] border-primary/20"
        aria-hidden="true"
      />
      <span
        className="absolute -bottom-24 left-1/3 size-44 rounded-full border-[20px] border-white/5"
        aria-hidden="true"
      />

      <span className="relative flex w-full items-center gap-4 p-4 md:gap-6 md:p-6">
        <span className="flex min-w-0 flex-1 flex-col items-start">
          <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-[10px] font-bold tracking-wide text-on-primary">
            <Trophy size={11} strokeWidth={2.4} aria-hidden="true" />
            PALING WORTH IT
          </span>

          <span className="mt-3">
            <BrandTag brand={product.brand} tone="light" />
          </span>

          <span className="mt-1 line-clamp-2 text-base font-bold leading-[22px] tracking-[-0.01em] md:text-xl md:leading-7">
            {product.name}
          </span>

          <span className="mt-2 flex flex-wrap items-baseline gap-x-2 tabular-nums">
            <span className="text-xl font-bold leading-[26px]">
              {rupiah(product.price.selling)}
            </span>
            {result.savings > 0 && (
              <span className="text-xs text-white/45 line-through">
                {rupiah(product.price.original)}
              </span>
            )}
          </span>

          {result.savings > 0 && (
            <span className="mt-1 text-xs font-semibold text-primary tabular-nums">
              Hemat {rupiah(result.savings)}
            </span>
          )}

          {result.outletCount !== null && locationName && (
            <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-white/70 tabular-nums">
              <MapPin size={11} strokeWidth={2} aria-hidden="true" />
              {result.outletCount} outlet di {locationName}
            </span>
          )}

          <span className="mt-3 inline-flex h-9 items-center gap-2 rounded-full bg-white pl-4 pr-1 text-xs font-semibold text-ink transition group-hover:bg-primary-light">
            Pesan sekarang
            <span className="grid size-7 place-items-center rounded-full bg-primary text-on-primary">
              <ArrowRight size={14} strokeWidth={2.2} />
            </span>
          </span>
        </span>

        <span className="relative size-28 shrink-0 sm:size-32 md:size-40">
          <img
            src={product.image}
            alt=""
            className="size-full rounded-[18px] bg-white/10 object-cover transition duration-500 group-hover:scale-105"
          />
          {result.discountPercent > 0 && (
            <span className="absolute -left-2.5 -top-2.5 grid size-12 place-items-center rounded-full bg-primary text-[13px] font-extrabold leading-none text-on-primary shadow-primary tabular-nums md:size-14 md:text-base">
              -{result.discountPercent}%
            </span>
          )}
        </span>
      </span>
    </button>
  );
}

/** Kartu tiket berlubang untuk promo peringkat 2 dst. */
function TicketCard({
  result,
  rank,
  onSelect,
  className = "",
}: {
  result: PromoResult;
  rank: number;
  onSelect: (product: Product) => void;
  className?: string;
}) {
  const { product } = result;

  return (
    <button
      type="button"
      onClick={() => onSelect(product)}
      className={`group relative flex w-[280px] shrink-0 snap-start overflow-hidden rounded-[16px] bg-surface text-left shadow-card transition hover:shadow-float focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:w-full ${className}`}
      aria-label={`Promo peringkat ${rank}: ${product.name}`}
    >
      {/* stub diskon */}
      <span className="flex w-[68px] shrink-0 flex-col items-center justify-center bg-primary-light py-3 text-ink">
        <span className="text-[10px] font-semibold text-primary-strong tabular-nums">
          #{rank}
        </span>
        {result.discountPercent > 0 ? (
          <>
            <span className="text-lg font-extrabold leading-6 tracking-[-0.02em] tabular-nums">
              {result.discountPercent}%
            </span>
            <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-primary-strong">
              Off
            </span>
          </>
        ) : (
          <TicketPercent size={20} strokeWidth={1.8} className="mt-1 text-primary-strong" />
        )}
      </span>

      {/* perforasi */}
      <span
        className="relative w-0 border-l-2 border-dashed border-border-subtle"
        aria-hidden="true"
      >
        <span className="absolute -left-[9px] -top-2 size-4 rounded-full bg-screen" />
        <span className="absolute -bottom-2 -left-[9px] size-4 rounded-full bg-screen" />
      </span>

      <span className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-3.5 pr-3">
        <img
          src={product.image}
          alt=""
          loading="lazy"
          className="size-14 shrink-0 rounded-[10px] bg-surface-alt object-cover"
        />
        <span className="flex min-w-0 flex-1 flex-col">
          <BrandTag brand={product.brand} />
          <span className="mt-0.5 truncate text-[13px] font-semibold leading-[18px] text-ink">
            {product.name}
          </span>
          <span className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
            <span className="text-sm font-bold text-ink">
              {rupiah(product.price.selling)}
            </span>
            {result.savings > 0 && (
              <span className="text-[10px] text-muted line-through">
                {rupiah(product.price.original)}
              </span>
            )}
          </span>
          {result.savings > 0 && (
            <span className="text-[11px] font-semibold text-primary-strong tabular-nums">
              Hemat {rupiah(result.savings)}
            </span>
          )}
        </span>
      </span>
    </button>
  );
}

/** Kartu juara hemat per brand. Ketuk untuk memfilter brand itu. */
function ChampionCard({
  result,
  active,
  locationName,
  onToggle,
}: {
  result: PromoResult;
  active: boolean;
  locationName: string | null;
  onToggle: () => void;
}) {
  const { product } = result;
  const info = brandById.get(product.brand);

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={active}
      className={`flex flex-col rounded-[16px] border-[1.5px] p-3 text-left shadow-card transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
        active
          ? "border-primary bg-primary-light"
          : "border-transparent bg-surface hover:border-border-subtle"
      }`}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="grid h-9 w-12 place-items-center rounded-[10px] bg-surface p-1 shadow-card">
          {info && (
            <img src={info.logo} alt="" className="max-h-full w-full object-contain" />
          )}
        </span>
        {active ? (
          <span className="rounded-full bg-ink px-2 py-0.5 text-[10px] font-bold text-white">
            Dipilih
          </span>
        ) : result.discountPercent > 0 ? (
          <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-on-primary tabular-nums">
            -{result.discountPercent}%
          </span>
        ) : null}
      </span>

      <span className="mt-2.5 text-xs font-medium text-secondary">
        {info?.name ?? product.brand}
      </span>
      <span className="truncate text-[13px] font-semibold leading-[18px] text-ink">
        {product.name}
      </span>
      <span className="mt-1 text-[11px] text-secondary tabular-nums">
        {rupiah(product.price.selling)}
        {result.savings > 0 && (
          <>
            {" · "}
            <span className="font-semibold text-primary-strong">
              hemat {formatShortRupiah(result.savings)}
            </span>
          </>
        )}
      </span>
      {result.outletCount !== null && locationName && (
        <span className="mt-1 inline-flex items-center gap-1 text-[10px] text-muted tabular-nums">
          <MapPin size={10} strokeWidth={2} aria-hidden="true" />
          {result.outletCount} outlet
        </span>
      )}
    </button>
  );
}

// ============================================================
// SECTION
// ============================================================

export function PromoSection({
  index,
  status,
  onRetry,
  onShowAll,
  onOpenCart,
}: {
  index: PromoIndex | null;
  status: PromoIndexStatus;
  onRetry: () => void;
  /** Buka hasil lengkap di kolom cari dengan query yang setara. */
  onShowAll: (query: string) => void;
  onOpenCart: () => void;
}) {
  const [tag, setTag] = useState<PromoTag | null>(null);
  const [maxPrice, setMaxPrice] = useState<number | null>(null);
  const [location, setLocation] = useState<string | null>(null);
  const [brand, setBrand] = useState<BrandKey | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  const query = useMemo<PromoQuery>(
    () => ({
      ...emptyPromoQuery(),
      tags: tag ? [tag] : [],
      maxPrice,
      location,
      brands: brand ? [brand] : [],
    }),
    [tag, maxPrice, location, brand],
  );

  const view = useMemo(() => {
    if (!index) return null;

    const { results } = findPromos(index, query, "worth");

    // Jumlah & harga termurah per jenis menu, mengikuti filter lain.
    const tagStats = new Map(
      TAG_OPTIONS.map((option) => {
        const matches = findPromos(
          index,
          { ...query, tags: option.tag ? [option.tag] : [] },
          "cheapest",
        ).results;
        return [
          option.tag ?? "all",
          { count: matches.length, from: matches[0]?.product.price.selling ?? null },
        ] as const;
      }),
    );

    // Promo terbaik tiap brand, tanpa filter brand agar bisa pindah brand.
    const bestByBrand = new Map<string, PromoResult>();
    for (const result of findPromos(index, { ...query, brands: [] }, "worth").results) {
      if (!bestByBrand.has(result.product.brand)) {
        bestByBrand.set(result.product.brand, result);
      }
    }
    const champions = brands
      .map((item) => bestByBrand.get(item.id))
      .filter((result): result is PromoResult => Boolean(result));

    const locations = LOCATION_OPTIONS.map((value) => ({
      value,
      label: titleCase(value),
      count: countPromoOutlets(index, value),
    })).filter((option) => option.count > 0);

    const maxSavings = results.reduce((max, result) => Math.max(max, result.savings), 0);

    return { results, tagStats, champions, locations, maxSavings };
  }, [index, query]);

  const hasFilters = Boolean(tag || maxPrice || location || brand);
  const locationName = location ? titleCase(location) : null;
  const resetFilters = () => {
    setTag(null);
    setMaxPrice(null);
    setLocation(null);
    setBrand(null);
  };

  const results = view?.results ?? [];
  const [spotlight, ...others] = results;
  const tickets = others.slice(0, 9);

  const pillBase =
    "inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
  const pillIdle = "border border-border-subtle bg-surface font-medium text-secondary hover:text-ink";
  const pillActive = "border-[1.5px] border-primary bg-primary-light font-semibold text-primary-strong";

  return (
    <section
      id="promo"
      className="mx-auto max-w-6xl scroll-mt-4 px-4 pt-6 md:pt-8"
      aria-labelledby="promo-finder-title"
    >
      {/* ===== HEADER ===== */}
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-primary-strong">
            <TicketPercent size={13} strokeWidth={2} aria-hidden="true" />
            Smart Promo Finder
          </p>
          <h2
            id="promo-finder-title"
            className="mt-0.5 text-base font-bold leading-[22px] tracking-[-0.01em] text-ink md:text-lg"
          >
            Promo paling worth it
          </h2>
          <p className="mt-0.5 text-xs text-secondary" aria-live="polite">
            {status !== "ready" || !view
              ? "Membandingkan diskon dari semua brand..."
              : results.length === 0
                ? "Tidak ada promo untuk filter ini"
                : `${results.length} promo · hemat sampai ${rupiah(view.maxSavings)}`}
          </p>
        </div>

        {hasFilters && (
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-surface px-3 text-xs font-semibold text-ink shadow-card transition hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <RotateCcw size={13} strokeWidth={2} />
            Reset
          </button>
        )}
      </div>

      {/* ===== JENIS MENU (STYLE.md 5.3 category grid) =====
          Satu kartu selebar section, kolom sama lebar:
          HP 5 kolom x 2 baris, tablet & desktop 10 kolom x 1 baris. */}
      <div
        className="mt-4 grid w-full grid-cols-5 gap-1 rounded-[16px] bg-surface p-1.5 shadow-card md:grid-cols-10 md:gap-1.5 md:p-2"
        role="group"
        aria-label="Jenis menu"
      >
        {TAG_OPTIONS.map((option) => {
          const active = tag === option.tag;
          const stats = view?.tagStats.get(option.tag ?? "all");
          const empty = Boolean(view) && !stats?.count;

          return (
            <button
              key={option.label}
              type="button"
              onClick={() => setTag(option.tag)}
              disabled={empty && !active}
              aria-pressed={active}
              title={
                stats?.from
                  ? `${option.label}: mulai ${rupiah(stats.from)}`
                  : option.label
              }
              className={`flex min-w-0 flex-col items-center rounded-[12px] border-[1.5px] px-1 py-2.5 text-center transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-45 md:py-3 ${
                active
                  ? "border-primary bg-primary-light"
                  : "border-transparent hover:bg-screen"
              }`}
            >
              <span
                className={`grid size-10 place-items-center rounded-full transition md:size-11 ${
                  active ? "bg-primary text-on-primary" : "bg-surface-alt text-ink"
                }`}
              >
                {option.icon}
              </span>
              <span
                className={`mt-1.5 w-full truncate text-[11px] leading-4 text-ink md:mt-2 md:text-xs ${
                  active ? "font-semibold" : "font-medium"
                }`}
              >
                {option.label}
              </span>
              {/* Selalu satu baris agar semua kolom sama tinggi. */}
              <span
                className={`mt-0.5 w-full truncate whitespace-nowrap text-[10px] leading-[14px] tabular-nums ${
                  active ? "text-primary-strong" : "text-muted"
                }`}
              >
                {!view ? (
                  <span className="mx-auto my-0.5 block h-2.5 w-10 animate-pulse rounded-full bg-surface-alt" />
                ) : stats?.from ? (
                  <>
                    {/* Kolom HP sempit: cukup harganya saja. */}
                    <span className="hidden sm:inline">mulai </span>
                    <span
                      className={`font-bold ${active ? "text-primary-strong" : "text-ink"}`}
                    >
                      {formatShortRupiah(stats.from, { withRp: false })}
                    </span>
                  </>
                ) : (
                  "kosong"
                )}
              </span>
            </button>
          );
        })}
      </div>

      {/* ===== LOKASI & BUDGET ===== */}
      <div
        className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 py-1"
        role="group"
        aria-label="Lokasi dan budget"
      >
        <label
          className={`relative ${pillBase} pr-8 focus-within:ring-2 focus-within:ring-primary ${
            location ? pillActive : pillIdle
          }`}
        >
          <MapPin size={14} strokeWidth={2} aria-hidden="true" />
          <span>{locationName ?? "Semua lokasi"}</span>
          <ChevronDown
            size={14}
            strokeWidth={2}
            className="pointer-events-none absolute right-3"
            aria-hidden="true"
          />
          <select
            value={location ?? ""}
            onChange={(event) => setLocation(event.target.value || null)}
            disabled={!view}
            className="absolute inset-0 cursor-pointer appearance-none opacity-0"
            aria-label="Pilih lokasi outlet"
          >
            <option value="">Semua lokasi</option>
            {view?.locations.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label} ({option.count} outlet)
              </option>
            ))}
          </select>
        </label>

        <span className="my-1.5 w-px shrink-0 bg-border-subtle" aria-hidden="true" />

        <button
          type="button"
          onClick={() => setMaxPrice(null)}
          aria-pressed={maxPrice === null}
          className={`${pillBase} ${maxPrice === null ? pillActive : pillIdle}`}
        >
          Semua harga
        </button>
        {PRICE_OPTIONS.map((price) => (
          <button
            key={price}
            type="button"
            onClick={() => setMaxPrice(maxPrice === price ? null : price)}
            aria-pressed={maxPrice === price}
            className={`${pillBase} tabular-nums ${maxPrice === price ? pillActive : pillIdle}`}
          >
            ≤ {formatShortRupiah(price)}
          </button>
        ))}
      </div>

      {/* ===== MEMUAT ===== */}
      {status === "loading" && (
        <div className="mt-4 md:grid md:grid-cols-2 md:gap-4" aria-hidden="true">
          <div className="h-[184px] animate-pulse rounded-[20px] bg-surface-alt md:h-full md:min-h-[232px]" />
          <div className="mt-3 flex gap-3 overflow-hidden md:mt-0 md:flex-col">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="h-[86px] w-[280px] shrink-0 animate-pulse rounded-[16px] bg-surface-alt md:w-full"
              />
            ))}
          </div>
        </div>
      )}

      {/* ===== GAGAL ===== */}
      {status === "error" && (
        <div className="mt-4 flex flex-col items-center rounded-[20px] bg-surface p-6 text-center shadow-card">
          <p className="text-sm font-semibold text-ink">Promo belum dapat dimuat</p>
          <p className="mt-1 text-xs text-secondary">
            Periksa koneksi internetmu, lalu coba lagi.
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-4 inline-flex h-10 items-center gap-2 rounded-full bg-ink px-4 text-xs font-semibold text-white transition hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            <RefreshCw size={14} /> Coba lagi
          </button>
        </div>
      )}

      {/* ===== KOSONG ===== */}
      {status === "ready" && view && results.length === 0 && (
        <div className="mt-4 flex flex-col items-center rounded-[20px] bg-surface p-6 text-center shadow-card">
          <span className="grid size-12 place-items-center rounded-full bg-primary-light text-primary-strong">
            <TicketPercent size={22} />
          </span>
          <p className="mt-3 text-sm font-semibold text-ink">
            Belum ada promo untuk kombinasi ini
          </p>
          <p className="mt-1 text-xs text-secondary">Longgarkan salah satu filter:</p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {maxPrice !== null && (
              <button type="button" onClick={() => setMaxPrice(null)} className={`${pillBase} ${pillIdle}`}>
                Semua harga
              </button>
            )}
            {location && (
              <button type="button" onClick={() => setLocation(null)} className={`${pillBase} ${pillIdle}`}>
                Semua lokasi
              </button>
            )}
            {tag && (
              <button type="button" onClick={() => setTag(null)} className={`${pillBase} ${pillIdle}`}>
                Semua jenis menu
              </button>
            )}
            {brand && (
              <button type="button" onClick={() => setBrand(null)} className={`${pillBase} ${pillIdle}`}>
                Semua brand
              </button>
            )}
          </div>
        </div>
      )}

      {/* ===== SPOTLIGHT + TIKET ===== */}
      {status === "ready" && spotlight && (
        <div className="mt-4 md:grid md:grid-cols-2 md:gap-4">
          <SpotlightCard
            result={spotlight}
            locationName={locationName}
            onSelect={setSelectedProduct}
          />

          {tickets.length > 0 && (
            <div className="mt-4 md:mt-0">
              <p className="mb-2 text-xs font-semibold text-secondary md:hidden">
                Deal berikutnya
              </p>
              <div className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto scroll-px-4 px-4 py-1 md:mx-0 md:flex-col md:overflow-visible md:px-0 md:py-0">
                {tickets.map((result, i) => (
                  <TicketCard
                    key={result.product.id}
                    result={result}
                    rank={i + 2}
                    onSelect={setSelectedProduct}
                    className={i >= 3 ? "md:hidden" : ""}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===== JUARA PER BRAND ===== */}
      {status === "ready" && view && view.champions.length > 1 && (
        <div className="mt-6">
          <div className="mb-2.5 flex items-end justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold tracking-[-0.01em] text-ink">
                Juara hemat tiap brand
              </h3>
              <p className="text-[11px] text-muted">
                Ketuk untuk lihat promo brand itu saja
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {view.champions.map((result) => (
              <ChampionCard
                key={result.product.brand}
                result={result}
                active={brand === result.product.brand}
                locationName={locationName}
                onToggle={() =>
                  setBrand(
                    brand === result.product.brand
                      ? null
                      : (result.product.brand as BrandKey),
                  )
                }
              />
            ))}
          </div>
        </div>
      )}

      {/* ===== LIHAT SEMUA ===== */}
      {/* Desktop menampilkan 4 promo, HP 10. Selebihnya di daftar lengkap. */}
      {status === "ready" && results.length > 4 && (
        <button
          type="button"
          onClick={() => onShowAll(buildPromoQuery(query) || "Semua promo")}
          className="mx-auto mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-full border-[1.5px] border-ink bg-surface text-sm font-semibold text-ink transition hover:bg-ink hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 md:w-auto md:px-8"
        >
          Lihat semua {results.length} promo
          <ArrowRight size={16} strokeWidth={2} />
        </button>
      )}

      {selectedProduct && (
        <ProductModal
          product={selectedProduct}
          onClose={() => setSelectedProduct(null)}
          onSuccess={() => {
            setSelectedProduct(null);
            onOpenCart();
          }}
        />
      )}
    </section>
  );
}
