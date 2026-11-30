import { useCallback, useEffect, useState } from "react";
import { getAllActiveProducts } from "./catalog";
import { getOutletLocations } from "./outlets";
import { PromoIndex, buildPromoIndex } from "./promoFinder";

export type PromoIndexStatus = "loading" | "ready" | "error";

/**
 * Memuat semua produk aktif + lokasi outlet sekali untuk Smart Promo Finder.
 * Dipakai di halaman utama lalu diteruskan ke section promo dan kolom cari.
 */
export function usePromoIndex() {
  const [request, setRequest] = useState(0);
  const [state, setState] = useState<{
    status: PromoIndexStatus;
    index: PromoIndex | null;
  }>({ status: "loading", index: null });

  useEffect(() => {
    let cancelled = false;

    Promise.all([getAllActiveProducts(), getOutletLocations()])
      .then(([products, outlets]) => {
        if (!cancelled) {
          setState({ status: "ready", index: buildPromoIndex(products, outlets) });
        }
      })
      .catch((error) => {
        console.error("Promo finder error:", error);
        if (!cancelled) setState({ status: "error", index: null });
      });

    return () => {
      cancelled = true;
    };
  }, [request]);

  const retry = useCallback(() => {
    setState({ status: "loading", index: null });
    setRequest((value) => value + 1);
  }, []);

  return { ...state, retry };
}
