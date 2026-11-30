import { AdminOrder } from "../../lib/admin";
import { BrandKey, brands } from "../../types/products";
import { toLocalPhone } from "../../utils/phone";
import { PERIODS, Period, STATUS_META } from "./format";
import { Sheet } from "./xlsx";

export function brandName(id: string) {
  return brands.find((brand) => brand.id === id)?.name ?? id.toUpperCase();
}

export function statusLabel(order: AdminOrder) {
  return STATUS_META[order.status]?.label ?? order.status;
}

/** "Ice, Less Sugar" dari daftar pilihan item. */
export function optionsText(item: AdminOrder["items"][number]) {
  return item.options.map((option) => option.value).join(", ");
}

/** "2× Aren Latte (Ice, Less Sugar); 1× Choco Muffin" */
export function itemsSummary(order: AdminOrder, separator = "; ") {
  return order.items
    .map((item) => {
      const options = optionsText(item);
      return `${item.qty}× ${item.name}${options ? ` (${options})` : ""}`;
    })
    .join(separator);
}

function orderBrands(order: AdminOrder) {
  return [...new Set(order.items.map((item) => item.brand))];
}

function outletName(order: AdminOrder, brand: string) {
  return order.outlets?.[brand as BrandKey]?.name ?? "";
}

/**
 * Sheet "Pesanan" berisi pesanan utuh. Kalau onlyBrand diisi, sheet "Item"
 * hanya berisi item brand itu (pesanan campuran tetap utuh di sheet "Pesanan").
 */
export function buildOrderSheets(
  orders: AdminOrder[],
  onlyBrand: string | null = null,
): Sheet[] {
  const orderSheet: Sheet = {
    name: "Pesanan",
    columns: [
      { header: "No. pesanan", width: 12 },
      { header: "Waktu", width: 17, format: "datetime" },
      { header: "Nama pembeli", width: 22 },
      { header: "No. HP", width: 16 },
      { header: "Status", width: 16 },
      { header: "Brand", width: 22 },
      { header: "Outlet", width: 36 },
      { header: "Item", width: 60 },
      { header: "Jumlah cup", width: 12, format: "number" },
      { header: "Subtotal (Rp)", width: 14, format: "number" },
      { header: "Fee admin (Rp)", width: 14, format: "number" },
      { header: "Total (Rp)", width: 14, format: "number" },
    ],
    rows: orders.map((order) => {
      const brandIds = orderBrands(order);

      return [
        order.id,
        new Date(order.created_at),
        order.customer_name,
        // Disimpan sebagai teks agar angka 0 di depan tidak hilang.
        order.customer_phone ? toLocalPhone(order.customer_phone) : "",
        statusLabel(order),
        brandIds.map(brandName).join(", "),
        brandIds
          .map((brand) => {
            const outlet = outletName(order, brand);
            return outlet ? `${brandName(brand)}: ${outlet}` : "";
          })
          .filter(Boolean)
          .join("; "),
        itemsSummary(order),
        order.items.reduce((total, item) => total + item.qty, 0),
        Number(order.subtotal),
        Number(order.admin_fee),
        Number(order.total),
      ];
    }),
  };

  const itemSheet: Sheet = {
    name: "Item",
    columns: [
      { header: "No. pesanan", width: 12 },
      { header: "Waktu", width: 17, format: "datetime" },
      { header: "Status", width: 16 },
      { header: "Nama pembeli", width: 22 },
      { header: "Brand", width: 16 },
      { header: "Outlet", width: 30 },
      { header: "Produk", width: 30 },
      { header: "Pilihan", width: 30 },
      { header: "Qty", width: 8, format: "number" },
      { header: "Harga satuan (Rp)", width: 16, format: "number" },
      { header: "Subtotal (Rp)", width: 14, format: "number" },
    ],
    rows: orders.flatMap((order) =>
      order.items
        .filter((item) => !onlyBrand || item.brand === onlyBrand)
        .map((item) => [
          order.id,
          new Date(order.created_at),
          statusLabel(order),
          order.customer_name,
          brandName(item.brand),
          outletName(order, item.brand),
          item.name,
          optionsText(item),
          item.qty,
          Number(item.unit_price),
          Number(item.subtotal),
        ]),
    ),
  };

  return [orderSheet, itemSheet];
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * pesanan-promoin-30-hari-2026-11-26.xlsx
 * pesanan-promoin-30-hari-fore-coffee-dibayar-2026-11-26.xlsx (dengan filter)
 */
export function exportFilename(
  period: Period,
  filterLabels: string[] = [],
  now = new Date(),
) {
  const label = PERIODS.find((item) => item.id === period)?.label ?? period;
  const pad = (value: number) => String(value).padStart(2, "0");
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const parts = [label, ...filterLabels].map(slugify).filter(Boolean);

  return `pesanan-promoin-${parts.join("-")}-${date}.xlsx`;
}
