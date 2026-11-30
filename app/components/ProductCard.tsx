"use client";

import { ReactNode, useState } from "react";
import { Plus } from "lucide-react";
import { Product } from "../types/products";

export function getDiscountPercent(price: Product["price"]) {
  if (!price.original || !price.selling || price.original <= price.selling) {
    return 0;
  }
  return Math.round(((price.original - price.selling) / price.original) * 100);
}

/** Kartu menu di grid produk dan hasil Smart Promo Finder. */
export function ProductCard({
  product,
  onSelect,
  imageBadge,
  eyebrow,
  children,
}: {
  product: Product;
  onSelect: (product: Product) => void;
  /** Label di pojok kiri bawah foto, misalnya "Paling worth it". */
  imageBadge?: ReactNode;
  /** Baris kecil di atas nama menu, misalnya logo brand. */
  eyebrow?: ReactNode;
  /** Info tambahan di bawah harga. */
  children?: ReactNode;
}) {
  const [isLoaded, setIsLoaded] = useState(false);
  const discount = getDiscountPercent(product.price);

  return (
    <button
      type="button"
      onClick={() => onSelect(product)}
      className="group flex flex-col rounded-[22px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-4 focus-visible:ring-offset-screen"
      aria-label={`Lihat detail ${product.name}`}
    >
      <div className="relative aspect-[4/5] w-full overflow-hidden rounded-[22px] bg-surface-alt">
        {!isLoaded && (
          <div className="absolute inset-0 animate-pulse bg-surface-alt" />
        )}

        <img
          src={product.image}
          alt=""
          loading="lazy"
          onLoad={() => setIsLoaded(true)}
          className={`absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105 ${
            isLoaded ? "opacity-100" : "opacity-0"
          }`}
        />

        {discount > 0 && (
          <span className="absolute left-2.5 top-2.5 z-20 rounded-full bg-ink px-2 py-1 text-[10px] font-bold text-white tabular-nums md:text-xs">
            -{discount}%
          </span>
        )}

        <span
          className="absolute right-2.5 top-2.5 z-20 grid size-8 place-items-center rounded-full bg-surface text-ink shadow-card transition group-hover:bg-primary group-hover:text-on-primary md:size-9"
          aria-hidden="true"
        >
          <Plus size={17} strokeWidth={2.2} />
        </span>

        {imageBadge && (
          <span className="absolute bottom-2.5 left-2.5 z-20">{imageBadge}</span>
        )}
      </div>

      <div className="mt-2.5 px-1">
        {eyebrow}

        <h3 className="line-clamp-2 text-[13px] font-semibold leading-[18px] text-ink md:text-sm md:leading-5">
          {product.name}
        </h3>

        <div className="mt-1 flex flex-wrap items-baseline gap-x-1.5 tabular-nums">
          <span className="text-sm font-bold text-ink md:text-base">
            Rp {product.price.selling.toLocaleString("id-ID")}
          </span>

          {product.price.original > product.price.selling && (
            <span className="text-[10px] text-muted line-through md:text-xs">
              Rp {product.price.original.toLocaleString("id-ID")}
            </span>
          )}
        </div>

        {children}
      </div>
    </button>
  );
}
