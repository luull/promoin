"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { BrandKey, Product, brands } from "../types/products";
import { ProductModal } from "./ProductModal";
import { ProductCard } from "./ProductCard";
import {
  PromoFinderResults,
  PromoSortTabs,
  PromoSuggestionChips,
} from "./PromoFinder";
import { SkeletonCard } from "./skeleton/SkeletonCard";
import { getProductsByBrand } from "../lib/catalog";
import {
  PromoIndex,
  PromoSort,
  findPromos,
  parsePromoQuery,
} from "../lib/promoFinder";
import { PromoIndexStatus } from "../lib/usePromoIndex";

export function ProductSection({
  brand,
  query,
  onQueryChange,
  promoIndex,
  promoStatus,
  onRetryPromo,
  onOpenCart,
}: {
  brand: BrandKey;
  /** Teks kolom cari. Disimpan di halaman agar section promo bisa mengisinya. */
  query: string;
  onQueryChange: (query: string) => void;
  promoIndex: PromoIndex | null;
  promoStatus: PromoIndexStatus;
  onRetryPromo: () => void;
  onOpenCart: () => void;
}) {
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [selectedCategory, setSelectedCategory] =
    useState<string>("All Category");

  // ===== Smart Promo Finder =====
  // Urutan pilihan pembeli berlaku selama kata urutan di query
  // ("termurah", "diskon terbesar") tidak berubah.
  const [sortChoice, setSortChoice] = useState<{
    sort: PromoSort;
    basis: PromoSort | null;
  } | null>(null);
  const [searchFocused, setSearchFocused] = useState(false);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const deferredQuery = useDeferredValue(query);

  // Pencarian dikosongkan (dari sini atau dari luar): urutan kembali default.
  const [previousQuery, setPreviousQuery] = useState(query);
  if (previousQuery !== query) {
    setPreviousQuery(query);
    if (!query.trim() && sortChoice) setSortChoice(null);
  }

  const categories = [
    "All Category",
    ...Array.from(new Set(products.map((p) => p.category))),
  ];

  const filteredProducts =
    selectedCategory === "All Category"
      ? products
      : products.filter((p) => p.category === selectedCategory);

  useEffect(() => {
    const fetchProducts = async () => {
      try {
        setLoadingProducts(true);

        setSelectedCategory("All Category");

        const data = await getProductsByBrand(brand);

        setProducts(data);
      } catch (err) {
        console.error("Fetch error:", err);
      } finally {
        setLoadingProducts(false);
      }
    };

    fetchProducts();
  }, [brand]);

  useEffect(
    () => () => {
      if (blurTimer.current) clearTimeout(blurTimer.current);
    },
    [],
  );

  const pickSuggestion = (value: string) => {
    onQueryChange(value);
    inputRef.current?.blur();
  };

  const parsedQuery = useMemo(
    () => parsePromoQuery(deferredQuery, promoIndex?.locations),
    [deferredQuery, promoIndex],
  );

  const activeSort: PromoSort =
    sortChoice && sortChoice.basis === parsedQuery.sort
      ? sortChoice.sort
      : (parsedQuery.sort ?? "worth");

  const finderOutcome = useMemo(
    () =>
      promoIndex && deferredQuery.trim()
        ? findPromos(promoIndex, parsedQuery, activeSort)
        : null,
    [promoIndex, deferredQuery, parsedQuery, activeSort],
  );

  const isSearching = query.trim().length > 0;
  const showSuggestions = searchFocused && !isSearching;
  const brandName = brands.find((b) => b.id === brand)?.name ?? brand;

  return (
    <section id="menu" className="mx-auto mt-6 max-w-6xl">
      {/* ===== STICKY SEARCH + CATEGORY / SORT ===== */}
      <div className="sticky top-0 z-40 bg-screen/90 px-4 pb-3 pt-3 backdrop-blur-xl">
        <div className="relative md:max-w-md">
          <Search
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted"
            size={18}
            strokeWidth={1.8}
            aria-hidden="true"
          />

          <input
            ref={inputRef}
            type="text"
            enterKeyHint="search"
            placeholder="Cari promo, misal: kopi di bawah 15rb"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            onFocus={() => {
              if (blurTimer.current) clearTimeout(blurTimer.current);
              setSearchFocused(true);
            }}
            onBlur={() => {
              // Jeda singkat agar ketukan pada chip saran tetap terbaca.
              blurTimer.current = setTimeout(() => setSearchFocused(false), 150);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
            className="h-12 w-full rounded-full border border-border-subtle bg-surface pl-11 pr-12 text-sm text-ink shadow-card outline-none transition placeholder:text-muted focus:border-primary focus:ring-4 focus:ring-primary/20"
            aria-label="Cari promo: menu, brand, harga, atau lokasi"
          />

          {query && (
            <button
              type="button"
              onClick={() => onQueryChange("")}
              className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-surface-alt text-secondary transition hover:bg-ink hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              aria-label="Hapus pencarian produk"
            >
              <X size={15} />
            </button>
          )}
        </div>

        <div className="mt-3">
          {isSearching ? (
            <PromoSortTabs
              value={activeSort}
              onChange={(sort) =>
                setSortChoice({ sort, basis: parsedQuery.sort })
              }
            />
          ) : showSuggestions ? (
            <PromoSuggestionChips onPick={pickSuggestion} />
          ) : (
            <div
              className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4"
              role="group"
              aria-label="Filter kategori"
            >
              {categories.map((c) => {
                const active = selectedCategory === c;

                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setSelectedCategory(c)}
                    aria-pressed={active}
                    className={`h-9 shrink-0 whitespace-nowrap rounded-full px-4 text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-screen ${
                      active
                        ? "bg-primary font-bold text-on-primary shadow-primary"
                        : "bg-surface-alt font-medium text-secondary hover:bg-[#e8e8e8] hover:text-ink"
                    }`}
                  >
                    {c}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {isSearching ? (
        <PromoFinderResults
          query={query}
          parsed={parsedQuery}
          sort={activeSort}
          results={finderOutcome?.results ?? []}
          outletCounts={finderOutcome?.outletCounts ?? null}
          index={promoIndex}
          status={promoStatus}
          onRetry={onRetryPromo}
          onQueryChange={onQueryChange}
          onSelectProduct={setSelectedProduct}
        />
      ) : (
        <>
          {/* ===== LIST HEADER ===== */}
          <div className="mb-3 mt-3 flex items-end justify-between gap-3 px-4">
            <div className="min-w-0">
              <h2 className="truncate text-base font-bold tracking-[-0.01em] text-ink">
                {selectedCategory === "All Category"
                  ? `Menu ${brandName}`
                  : selectedCategory}
              </h2>
            </div>
            {!loadingProducts && (
              <span className="shrink-0 text-xs font-semibold text-primary-strong tabular-nums">
                {filteredProducts.length} menu
              </span>
            )}
          </div>

          {/* ===== PRODUCTS ===== */}
          <div className="grid grid-cols-2 gap-x-3 gap-y-5 px-4 md:grid-cols-3 md:gap-x-4 lg:grid-cols-4">
            {loadingProducts &&
              Array.from({ length: 8 }).map((_, i) => <SkeletonCard key={i} />)}

            {!loadingProducts &&
              filteredProducts.map((p, i) => (
                <ProductCard
                  key={p.id ?? i}
                  product={p}
                  onSelect={setSelectedProduct}
                />
              ))}
          </div>
        </>
      )}

      {/* MODAL */}
      {selectedProduct && (
        <ProductModal
          product={selectedProduct}
          onClose={() => setSelectedProduct(null)}
          onSuccess={() => {
            setSelectedProduct(null);
            onOpenCart?.();
          }}
        />
      )}
    </section>
  );
}
