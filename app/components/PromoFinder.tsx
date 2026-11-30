"use client";

import { ReactNode, useMemo } from "react";
import {
  LayoutGrid,
  MapPin,
  Percent,
  RefreshCw,
  Search,
  SearchX,
  Sparkles,
  Store,
  Trophy,
  Wallet,
  X,
} from "lucide-react";
import { Product, brands } from "../types/products";
import {
  PROMO_SORT_LABELS,
  PROMO_SUGGESTIONS,
  PromoFilterKey,
  PromoIndex,
  PromoQuery,
  PromoResult,
  PromoSort,
  buildPromoQuery,
  describePromoQuery,
  formatRupiah,
  getPromoRelaxations,
  withoutPromoFilter,
} from "../lib/promoFinder";
import { ProductCard } from "./ProductCard";
import { SkeletonCard } from "./skeleton/SkeletonCard";

export type PromoFinderStatus = "idle" | "loading" | "ready" | "error";

const brandById = new Map(brands.map((brand) => [brand.id, brand]));

const FILTER_ICONS: Record<PromoFilterKey, ReactNode> = {
  brands: <Store size={12} strokeWidth={2} />,
  tags: <LayoutGrid size={12} strokeWidth={2} />,
  price: <Wallet size={12} strokeWidth={2} />,
  discount: <Percent size={12} strokeWidth={2} />,
  location: <MapPin size={12} strokeWidth={2} />,
  terms: <Search size={12} strokeWidth={2} />,
};

const chipRowClass = "no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4";

export function PromoSortTabs({
  value,
  onChange,
}: {
  value: PromoSort;
  onChange: (sort: PromoSort) => void;
}) {
  return (
    <div className={chipRowClass} role="group" aria-label="Urutkan promo">
      {(Object.keys(PROMO_SORT_LABELS) as PromoSort[]).map((sort) => {
        const active = sort === value;

        return (
          <button
            key={sort}
            type="button"
            onClick={() => onChange(sort)}
            aria-pressed={active}
            className={`h-9 shrink-0 whitespace-nowrap rounded-full px-4 text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-screen ${
              active
                ? "bg-primary font-bold text-on-primary shadow-primary"
                : "bg-surface-alt font-medium text-secondary hover:bg-[#e8e8e8] hover:text-ink"
            }`}
          >
            {PROMO_SORT_LABELS[sort]}
          </button>
        );
      })}
    </div>
  );
}

export function PromoSuggestionChips({
  onPick,
  wrap = false,
}: {
  onPick: (query: string) => void;
  wrap?: boolean;
}) {
  return (
    <div
      className={wrap ? "flex flex-wrap justify-center gap-2" : chipRowClass}
      role="group"
      aria-label="Contoh pencarian promo"
    >
      {PROMO_SUGGESTIONS.map((suggestion) => (
        <button
          key={suggestion}
          type="button"
          // Jangan ambil fokus dari kolom cari, supaya klik tidak hilang saat blur.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onPick(suggestion)}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-surface px-3.5 text-xs font-medium text-ink shadow-card transition hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Sparkles
            size={13}
            strokeWidth={2}
            className="text-primary-strong"
            aria-hidden="true"
          />
          {suggestion}
        </button>
      ))}
    </div>
  );
}

function BrandLine({ brand }: { brand: string }) {
  const info = brandById.get(brand);
  if (!info) return null;

  return (
    <p className="mb-1 flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-secondary">
      <img
        src={info.logo}
        alt=""
        className="h-3.5 w-auto max-w-8 shrink-0 object-contain"
      />
      <span className="truncate">{info.name}</span>
    </p>
  );
}

function BestDealBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-1 text-[10px] font-bold text-on-primary shadow-primary md:text-[11px]">
      <Trophy size={11} strokeWidth={2.4} aria-hidden="true" />
      Paling worth it
    </span>
  );
}

export function PromoFinderResults({
  query,
  parsed,
  sort,
  results,
  outletCounts,
  index,
  status,
  onRetry,
  onQueryChange,
  onSelectProduct,
}: {
  query: string;
  parsed: PromoQuery;
  sort: PromoSort;
  results: PromoResult[];
  outletCounts: Map<string, number> | null;
  index: PromoIndex | null;
  status: PromoFinderStatus;
  onRetry: () => void;
  onQueryChange: (query: string) => void;
  onSelectProduct: (product: Product) => void;
}) {
  const chips = describePromoQuery(parsed);
  const isReady = status === "ready" && index !== null;
  const isEmpty = isReady && results.length === 0;

  const relaxations = useMemo(
    () => (isEmpty && index ? getPromoRelaxations(index, parsed) : []),
    [isEmpty, index, parsed],
  );

  const brandCount = new Set(results.map((result) => result.product.brand)).size;
  const maxSavings = results.reduce(
    (max, result) => Math.max(max, result.savings),
    0,
  );

  const locationName = chips.find((chip) => chip.key === "location")?.label;
  const outletSummary =
    outletCounts && index
      ? brands
          .filter((brand) => index.availableBrands.has(brand.id))
          .map((brand) => ({ name: brand.name, count: outletCounts.get(brand.id) ?? 0 }))
          .filter((item) => item.count > 0)
      : [];

  const hiddenBrands =
    isReady && parsed.brands.length > 0
      ? parsed.brands.filter((brand) => !index.availableBrands.has(brand))
      : [];

  let emptyTitle = "Belum ada promo yang cocok";
  let emptyText =
    relaxations.length > 0
      ? "Coba longgarkan salah satu filter ini:"
      : "Coba kata lain atau pilih contoh pencarian di bawah.";

  if (hiddenBrands.length > 0 && hiddenBrands.length === parsed.brands.length) {
    emptyTitle = `${hiddenBrands
      .map((brand) => brandById.get(brand)?.name ?? brand)
      .join(" & ")} sedang tidak tersedia`;
    emptyText = "Coba brand lain atau contoh pencarian di bawah.";
  } else if (parsed.location && outletCounts && outletSummary.length === 0) {
    emptyTitle = `Belum ada outlet di ${locationName}`;
    emptyText =
      relaxations.length > 0
        ? "Coba kota atau area lain, atau longgarkan filter ini:"
        : "Coba kota atau area lain, misalnya Jakarta Selatan atau Bekasi.";
  }

  return (
    <>
      {/* ===== HEADER HASIL ===== */}
      <div className="mb-3 mt-3 px-4">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold tracking-[-0.01em] text-ink">
              Promo untuk “{query.trim()}”
            </h2>
            <p className="mt-0.5 text-[11px] text-muted" aria-live="polite">
              {!isReady
                ? "Mencari dari semua brand..."
                : results.length === 0
                  ? "Dicari dari semua brand"
                  : [
                      `Dari ${brandCount} brand`,
                      maxSavings > 0 ? `hemat sampai ${formatRupiah(maxSavings)}` : null,
                      `urut ${PROMO_SORT_LABELS[sort].toLowerCase()}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
            </p>
          </div>
          {isReady && (
            <span className="shrink-0 text-xs font-semibold text-primary-strong tabular-nums">
              {results.length} promo
            </span>
          )}
        </div>

        {chips.length > 0 && (
          <div
            className="mt-2.5 flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Filter dari pencarianmu"
          >
            <span className="text-[11px] font-medium text-secondary">Filter:</span>
            {chips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() =>
                  onQueryChange(buildPromoQuery(withoutPromoFilter(parsed, chip.key)))
                }
                className="inline-flex h-7 max-w-full items-center gap-1 rounded-full bg-primary-light pl-2.5 pr-1.5 text-[11px] font-semibold text-ink transition hover:bg-primary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                aria-label={`Hapus filter ${chip.label}`}
              >
                <span className="shrink-0 text-primary-strong">
                  {FILTER_ICONS[chip.key]}
                </span>
                <span className="truncate">{chip.label}</span>
                <X size={12} strokeWidth={2.2} className="shrink-0 text-secondary" />
              </button>
            ))}
          </div>
        )}

        {outletSummary.length > 0 && (
          <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-4 text-secondary">
            <MapPin
              size={12}
              strokeWidth={2}
              className="mt-0.5 shrink-0 text-primary-strong"
              aria-hidden="true"
            />
            <span>
              Outlet di {locationName}:{" "}
              {outletSummary
                .map((item) => `${item.name} (${item.count})`)
                .join(" · ")}
            </span>
          </p>
        )}
      </div>

      {/* ===== MEMUAT ===== */}
      {(status === "idle" || status === "loading") && (
        <div className="grid grid-cols-2 gap-x-3 gap-y-5 px-4 md:grid-cols-3 md:gap-x-4 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      )}

      {/* ===== GAGAL ===== */}
      {status === "error" && (
        <div className="mx-4 flex min-h-56 flex-col items-center justify-center rounded-[24px] bg-surface p-6 text-center shadow-card">
          <div className="grid size-12 place-items-center rounded-full bg-red-50 text-red-500">
            <SearchX size={22} />
          </div>
          <p className="mt-4 text-sm font-semibold text-ink">
            Promo belum dapat dimuat
          </p>
          <p className="mt-1 max-w-64 text-xs leading-5 text-secondary">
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
      {isEmpty && (
        <div className="mx-4 flex flex-col items-center rounded-[24px] bg-surface p-6 text-center shadow-card">
          <div className="grid size-12 place-items-center rounded-full bg-primary-light text-primary-strong">
            <SearchX size={22} />
          </div>
          <p className="mt-4 text-sm font-semibold text-ink">{emptyTitle}</p>
          <p className="mt-1 max-w-72 text-xs leading-5 text-secondary">
            {emptyText}
          </p>

          {relaxations.length > 0 && (
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              {relaxations.map((relaxation) => (
                <button
                  key={relaxation.key}
                  type="button"
                  onClick={() => onQueryChange(relaxation.query)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-ink px-4 text-xs font-semibold text-white transition hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                >
                  {relaxation.label}
                  <span className="rounded-full bg-white/15 px-1.5 py-0.5 text-[10px] tabular-nums">
                    {relaxation.count}
                  </span>
                </button>
              ))}
            </div>
          )}

          <p className="mt-5 text-[11px] font-medium text-muted">
            Atau coba cari:
          </p>
          <div className="mt-2">
            <PromoSuggestionChips onPick={onQueryChange} wrap />
          </div>
        </div>
      )}

      {/* ===== HASIL ===== */}
      {isReady && results.length > 0 && (
        <div className="grid grid-cols-2 gap-x-3 gap-y-5 px-4 md:grid-cols-3 md:gap-x-4 lg:grid-cols-4">
          {results.map((result, i) => (
            <ProductCard
              key={result.product.id}
              product={result.product}
              onSelect={onSelectProduct}
              imageBadge={
                i === 0 && sort === "worth" && results.length > 1 ? (
                  <BestDealBadge />
                ) : undefined
              }
              eyebrow={<BrandLine brand={result.product.brand} />}
            >
              {result.savings > 0 ? (
                <p className="mt-1 text-[11px] font-semibold text-primary-strong tabular-nums">
                  Hemat {formatRupiah(result.savings)}
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-muted">Harga normal</p>
              )}
              {result.outletCount !== null && (
                <p className="mt-0.5 flex min-w-0 items-center gap-1 text-[11px] text-secondary tabular-nums">
                  <MapPin
                    size={11}
                    strokeWidth={2}
                    className="shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    {result.outletCount} outlet di {locationName}
                  </span>
                </p>
              )}
            </ProductCard>
          ))}
        </div>
      )}
    </>
  );
}
