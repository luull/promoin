"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  LoaderCircle,
  ReceiptText,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import {
  AdminAuthError,
  AdminOrder,
  AdminOrderPage,
  MAX_ORDER_EXPORT,
  OrderSearchFilters,
  OrderStatus,
  adminSearchOrders,
} from "../../lib/admin";
import { BrandKey, brands } from "../../types/products";
import { toLocalPhone } from "../../utils/phone";
import {
  Period,
  STATUS_META,
  formatDateTime,
  formatRupiah,
  periodStart,
} from "./format";
import {
  brandName,
  buildOrderSheets,
  exportFilename,
  itemsSummary,
} from "./orderExport";
import { downloadXlsx } from "./xlsx";

const PAGE_SIZES = [20, 50, 100];
const SEARCH_DELAY_MS = 350;
/** Sama dengan batas p_search di admin_search_orders. */
const MAX_SEARCH_LENGTH = 80;

const STATUS_OPTIONS = Object.entries(STATUS_META) as [
  OrderStatus,
  (typeof STATUS_META)[OrderStatus],
][];

function toFilters(
  period: Period,
  status: OrderStatus | "all",
  brand: BrandKey | "all",
  search: string,
): OrderSearchFilters {
  return {
    from: periodStart(period),
    status: status === "all" ? null : status,
    brand: brand === "all" ? null : brand,
    search,
  };
}

/** [1, "…", 4, 5, 6, "…", 12]: halaman pertama, terakhir, dan sekitar halaman aktif. */
function pageItems(current: number, count: number): (number | "gap")[] {
  const pages = new Set([0, count - 1, current - 1, current, current + 1]);
  const sorted = [...pages]
    .filter((page) => page >= 0 && page < count)
    .sort((a, b) => a - b);

  return sorted.flatMap((page, index) =>
    index > 0 && page - sorted[index - 1] > 1
      ? (["gap", page] as const)
      : [page],
  );
}

/** Tampilan tabel untuk filter "Semua": cari, filter, halaman, dan export Excel. */
export function OrderTable({
  token,
  period,
  reloadKey,
  onSessionExpired,
}: {
  token: string;
  period: Period;
  /** Naik saat dashboard dimuat ulang, agar tabel ikut segar. */
  reloadKey: number;
  onSessionExpired: () => void;
}) {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [brand, setBrand] = useState<BrandKey | "all">("all");
  const [status, setStatus] = useState<OrderStatus | "all">("all");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
  const [data, setData] = useState<AdminOrderPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [notice, setNotice] = useState("");
  const [lastPeriod, setLastPeriod] = useState(period);
  const tableRef = useRef<HTMLDivElement>(null);

  // Periode diganti dari dashboard: mulai lagi dari halaman pertama.
  if (period !== lastPeriod) {
    setLastPeriod(period);
    setPage(0);
  }

  // Cari otomatis setelah admin berhenti mengetik.
  useEffect(() => {
    const value = searchInput.trim();
    if (value === search) return;

    const timer = setTimeout(() => {
      setSearch(value);
      setPage(0);
    }, SEARCH_DELAY_MS);

    return () => clearTimeout(timer);
  }, [searchInput, search]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError("");

      try {
        const result = await adminSearchOrders(
          token,
          toFilters(period, status, brand, search),
          page * pageSize,
          pageSize,
        );
        if (cancelled) return;

        // Halaman ini kosong karena datanya berkurang: pindah ke halaman terakhir.
        if (result.orders.length === 0 && result.total > 0 && page > 0) {
          setPage(Math.ceil(result.total / pageSize) - 1);
          return;
        }

        setData(result);
      } catch (loadError) {
        if (cancelled) return;
        if (loadError instanceof AdminAuthError) {
          onSessionExpired();
          return;
        }
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Pesanan gagal dimuat.",
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();

    return () => {
      cancelled = true;
    };
  }, [
    token,
    period,
    status,
    brand,
    search,
    page,
    pageSize,
    reloadKey,
    onSessionExpired,
  ]);

  const total = data?.total ?? 0;
  const orders = data?.orders ?? [];
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const firstRow = total === 0 ? 0 : page * pageSize + 1;
  const lastRow = Math.min(total, page * pageSize + orders.length);
  const hasFilter = search !== "" || brand !== "all" || status !== "all";
  const initialLoading = loading && !data;

  function resetMessages() {
    setNotice("");
    setExportError("");
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearch(searchInput.trim());
    setPage(0);
    resetMessages();
  }

  function resetFilters() {
    setSearchInput("");
    setSearch("");
    setBrand("all");
    setStatus("all");
    setPage(0);
    resetMessages();
  }

  function goToPage(next: number) {
    setPage(Math.min(Math.max(next, 0), pageCount - 1));
    tableRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function handleExport() {
    setExporting(true);
    resetMessages();

    try {
      const result = await adminSearchOrders(
        token,
        toFilters(period, status, brand, search),
        0,
        MAX_ORDER_EXPORT,
      );

      if (result.orders.length === 0) {
        setExportError("Tidak ada pesanan untuk diexport.");
        return;
      }

      downloadXlsx(
        buildOrderSheets(result.orders, brand === "all" ? null : brand),
        exportFilename(period, [
          brand === "all" ? "" : brandName(brand),
          status === "all" ? "" : STATUS_META[status].label,
          search ? `cari ${search}` : "",
        ]),
      );

      setNotice(
        result.total > result.orders.length
          ? `File berisi ${result.orders.length} pesanan terbaru dari ${result.total} (batas export ${MAX_ORDER_EXPORT}). Persempit periode atau filter untuk sisanya.`
          : `${result.orders.length} pesanan diexport ke Excel.`,
      );
    } catch (exportFailure) {
      if (exportFailure instanceof AdminAuthError) {
        onSessionExpired();
        return;
      }
      setExportError(
        exportFailure instanceof Error
          ? exportFailure.message
          : "Export gagal. Coba lagi sebentar.",
      );
    } finally {
      setExporting(false);
    }
  }

  return (
    <div>
      {/* ===== SEARCH + FILTER ===== */}
      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <form
          role="search"
          onSubmit={handleSearchSubmit}
          className="relative md:w-80 md:shrink-0"
        >
          <Search
            className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted"
            size={17}
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchInput}
            onChange={(event) => {
              setSearchInput(event.target.value);
              resetMessages();
            }}
            maxLength={MAX_SEARCH_LENGTH}
            placeholder="No. pesanan, nama, HP, atau menu"
            className="h-11 w-full rounded-full border border-border-subtle bg-surface pl-11 pr-11 text-sm text-ink shadow-card outline-none transition placeholder:text-muted focus:border-primary focus:ring-4 focus:ring-primary/20 [&::-webkit-search-cancel-button]:hidden"
            aria-label="Cari pesanan"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => {
                setSearchInput("");
                setSearch("");
                setPage(0);
                resetMessages();
              }}
              className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-surface-alt text-secondary transition hover:bg-ink hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              aria-label="Hapus pencarian"
            >
              <X size={14} />
            </button>
          )}
        </form>

        <div className="grid grid-cols-2 gap-2 md:flex">
          <FilterSelect
            label="Filter brand"
            value={brand}
            active={brand !== "all"}
            onChange={(value) => {
              setBrand(value as BrandKey | "all");
              setPage(0);
              resetMessages();
            }}
          >
            <option value="all">Semua brand</option>
            {brands.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </FilterSelect>

          <FilterSelect
            label="Filter status"
            value={status}
            active={status !== "all"}
            onChange={(value) => {
              setStatus(value as OrderStatus | "all");
              setPage(0);
              resetMessages();
            }}
          >
            <option value="all">Semua status</option>
            {STATUS_OPTIONS.map(([id, meta]) => (
              <option key={id} value={id}>
                {meta.label}
              </option>
            ))}
          </FilterSelect>
        </div>
      </div>

      {/* ===== SUMMARY + EXPORT ===== */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <p className="text-xs text-secondary tabular-nums" aria-live="polite">
            {initialLoading
              ? "Memuat pesanan…"
              : total === 0
                ? "0 pesanan"
                : `Menampilkan ${firstRow}–${lastRow} dari ${total} pesanan`}
          </p>
          {hasFilter && (
            <button
              type="button"
              onClick={resetFilters}
              className="flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold text-secondary transition hover:bg-surface-alt hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <RotateCcw size={13} strokeWidth={2} />
              Reset filter
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={handleExport}
          disabled={exporting || initialLoading || total === 0}
          className="flex h-10 shrink-0 items-center gap-2 rounded-full bg-ink px-4 text-xs font-bold text-white transition hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-surface-alt disabled:text-muted"
        >
          {exporting ? (
            <LoaderCircle size={15} className="animate-spin" />
          ) : (
            <Download size={15} strokeWidth={2} />
          )}
          Export Excel
        </button>
      </div>

      {(error || exportError) && (
        <p
          role="alert"
          className="mt-3 rounded-2xl bg-red-50 px-4 py-3 text-xs leading-5 text-red-600"
        >
          {error || exportError}
        </p>
      )}
      <p
        role="status"
        className={`text-xs leading-5 text-primary-strong ${notice ? "mt-3 font-medium" : "sr-only"}`}
      >
        {notice}
      </p>

      {/* ===== TABLE ===== */}
      <div ref={tableRef} className="scroll-mt-40">
        {!loading && !error && total === 0 ? (
          <div className="mt-3 flex min-h-48 flex-col items-center justify-center rounded-[24px] bg-surface p-6 text-center shadow-card">
            <span className="grid size-12 place-items-center rounded-full bg-primary-light text-primary-strong">
              <ReceiptText size={22} strokeWidth={1.8} />
            </span>
            <p className="mt-3 text-sm font-semibold text-ink">
              {hasFilter
                ? "Tidak ada pesanan yang cocok"
                : "Belum ada pesanan pada periode ini"}
            </p>
            <p className="mt-1 text-xs text-muted">
              {hasFilter
                ? "Coba kata kunci, brand, atau status lain."
                : "Coba pilih periode lain."}
            </p>
          </div>
        ) : (
          <div
            className={`mt-3 overflow-x-auto rounded-[24px] bg-surface shadow-card transition-opacity ${
              loading && data ? "opacity-60" : ""
            }`}
            aria-busy={loading}
          >
            <table className="w-full min-w-[880px] border-collapse text-left text-xs tabular-nums">
              <caption className="sr-only">
                Daftar pesanan, halaman {page + 1} dari {pageCount}
              </caption>
              <thead>
                <tr className="border-b border-border-subtle text-[11px] text-muted">
                  {[
                    "No.",
                    "Waktu",
                    "Pembeli",
                    "Item",
                    "Outlet",
                    "Status",
                    "Total",
                  ].map((label) => (
                    <th
                      key={label}
                      scope="col"
                      className={`px-4 py-3 font-medium ${label === "Total" ? "text-right" : ""}`}
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {initialLoading
                  ? Array.from({ length: 6 }).map((_, i) => (
                      <tr
                        key={i}
                        className="border-b border-border-subtle last:border-0"
                      >
                        <td colSpan={7} className="px-4 py-3">
                          <span className="block h-5 animate-pulse rounded-full bg-surface-alt" />
                        </td>
                      </tr>
                    ))
                  : orders.map((order) => (
                      <OrderRow key={order.id} order={order} />
                    ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ===== PAGINATION ===== */}
      {total > 0 && (
        <nav
          aria-label="Halaman pesanan"
          className="mt-3 flex flex-wrap items-center justify-between gap-3"
        >
          <label className="flex items-center gap-2 text-xs text-secondary">
            Baris
            <span className="relative">
              <select
                value={pageSize}
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setPage(0);
                }}
                className="h-9 appearance-none rounded-full border border-border-subtle bg-surface pl-3 pr-8 text-xs font-semibold text-ink outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/20 tabular-nums"
              >
                {PAGE_SIZES.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={14}
                className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
            </span>
          </label>

          <div className="flex items-center gap-1">
            <PageButton
              label="Halaman sebelumnya"
              disabled={page === 0 || loading}
              onClick={() => goToPage(page - 1)}
            >
              <ChevronLeft size={16} strokeWidth={2} />
            </PageButton>

            {pageItems(page, pageCount).map((item, index) =>
              item === "gap" ? (
                <span
                  key={`gap-${index}`}
                  className="grid size-9 place-items-center text-xs text-muted"
                  aria-hidden="true"
                >
                  …
                </span>
              ) : (
                <PageButton
                  key={item}
                  label={`Halaman ${item + 1}`}
                  current={item === page}
                  disabled={loading && item !== page}
                  onClick={() => goToPage(item)}
                >
                  {item + 1}
                </PageButton>
              ),
            )}

            <PageButton
              label="Halaman berikutnya"
              disabled={page >= pageCount - 1 || loading}
              onClick={() => goToPage(page + 1)}
            >
              <ChevronRight size={16} strokeWidth={2} />
            </PageButton>
          </div>
        </nav>
      )}
    </div>
  );
}

function FilterSelect({
  label,
  value,
  active,
  onChange,
  children,
}: {
  label: string;
  value: string;
  active: boolean;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  return (
    <span className="relative min-w-0">
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={label}
        className={`h-11 w-full appearance-none truncate rounded-full border bg-surface pl-4 pr-9 text-xs font-semibold shadow-card outline-none transition focus:ring-4 focus:ring-primary/20 md:w-44 ${
          active
            ? "border-ink text-ink"
            : "border-border-subtle text-secondary focus:border-primary"
        }`}
      >
        {children}
      </select>
      <ChevronDown
        size={15}
        className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-muted"
        aria-hidden="true"
      />
    </span>
  );
}

function PageButton({
  label,
  current = false,
  disabled,
  onClick,
  children,
}: {
  label: string;
  current?: boolean;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || current}
      aria-label={label}
      aria-current={current ? "page" : undefined}
      className={`grid size-9 place-items-center rounded-full text-xs font-semibold tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
        current
          ? "bg-ink text-white"
          : "bg-surface text-secondary shadow-card hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
      }`}
    >
      {children}
    </button>
  );
}

function OrderRow({ order }: { order: AdminOrder }) {
  const meta = STATUS_META[order.status] ?? STATUS_META.new;
  const outlets = Object.entries(order.outlets ?? {}).filter(
    ([, outlet]) => outlet?.name,
  );

  return (
    <tr className="border-b border-border-subtle align-top last:border-0 hover:bg-screen">
      <td className="whitespace-nowrap px-4 py-3 font-semibold text-ink">
        #{order.id}
      </td>
      <td className="whitespace-nowrap px-4 py-3 text-secondary">
        {formatDateTime(order.created_at)}
      </td>
      <td className="px-4 py-3">
        <p className="max-w-40 truncate font-semibold text-ink">
          {order.customer_name}
        </p>
        {order.customer_phone && (
          <a
            href={`https://wa.me/${order.customer_phone}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] font-medium text-primary-strong hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {toLocalPhone(order.customer_phone)}
          </a>
        )}
      </td>
      <td className="px-4 py-3 text-secondary">
        <p className="line-clamp-2 max-w-72" title={itemsSummary(order)}>
          {itemsSummary(order, " · ")}
        </p>
      </td>
      <td className="px-4 py-3 text-secondary">
        {outlets.length === 0 ? (
          <span className="text-muted">-</span>
        ) : (
          outlets.map(([brand, outlet]) => (
            <p key={brand} className="max-w-56 truncate" title={outlet!.name}>
              <span className="font-medium text-ink">{brandName(brand)}</span>{" "}
              {outlet!.name}
            </p>
          ))
        )}
      </td>
      <td className="whitespace-nowrap px-4 py-3">
        <span
          className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${meta.className}`}
        >
          {meta.label}
        </span>
      </td>
      <td className="whitespace-nowrap px-4 py-3 text-right font-bold text-ink">
        {formatRupiah(order.total)}
      </td>
    </tr>
  );
}
