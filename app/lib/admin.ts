import { BrandKey } from "../types/products";
import { BrandSetting } from "./brandSettings";
import { StoreSettings } from "./storeSettings";
import { getSupabaseClient } from "./supabase";

/** Alur: new -> paid -> processing -> done. cancelled = dibatalkan. */
export type OrderStatus = "new" | "paid" | "processing" | "done" | "cancelled";

export type AdminSession = {
  token: string;
  username: string;
  expires_at: string;
};

export type DashboardBrandRow = {
  brand: string;
  paid_orders: number;
  cups: number;
  revenue: number;
};

export type DashboardData = {
  totals: {
    /** Pesanan yang sudah dibayar: paid + processing + done. */
    paid_orders: number;
    paid_revenue: number;
    /** Tidak ada jika supabase/admin.sql belum dijalankan ulang. */
    status_counts?: Record<OrderStatus, number>;
  };
  brands: DashboardBrandRow[];
};

export type AdminOrder = {
  id: number;
  customer_name: string;
  /** Format 628xxxxxxxxx. null untuk pesanan sebelum nomor HP diwajibkan. */
  customer_phone: string | null;
  status: OrderStatus;
  subtotal: number;
  admin_fee: number;
  total: number;
  outlets: Partial<Record<BrandKey, { id: number; name: string }>>;
  created_at: string;
  items: {
    brand: string;
    name: string;
    qty: number;
    unit_price: number;
    subtotal: number;
    options: { name: string; value: string }[];
  }[];
};

/** Baris tabel products apa adanya, tanpa diskon brand. */
export type AdminProduct = {
  id: number;
  product_id: string;
  brand: string;
  name: string;
  description: string | null;
  image_url: string | null;
  category: string | null;
  original_price: number;
  selling_price: number;
  is_active: boolean;
  has_options: boolean;
  /** null = urutan bawaan (di belakang produk yang punya urutan). */
  display_order: number | null;
};

export type AdminProductInput = {
  name: string;
  description: string;
  category: string;
  image_url: string;
  original_price: number;
  selling_price: number;
  is_active: boolean;
  display_order: number | null;
};

/** Sesi tidak valid atau kedaluwarsa. Halaman admin kembali ke login. */
export class AdminAuthError extends Error {
  constructor() {
    super("Sesi admin berakhir. Silakan login lagi.");
    this.name = "AdminAuthError";
  }
}

const SESSION_KEY = "promoin_admin_session";

/** Pesan untuk exception yang dilempar fungsi admin di supabase/admin.sql. */
const ADMIN_ERROR_MESSAGES: Record<string, string> = {
  INVALID_PRODUCT_NAME: "Nama produk wajib diisi, maksimal 120 karakter.",
  INVALID_PRODUCT_DESCRIPTION: "Deskripsi maksimal 1000 karakter.",
  INVALID_PRODUCT_CATEGORY: "Kategori maksimal 60 karakter.",
  INVALID_PRODUCT_IMAGE: "URL gambar harus diawali https://.",
  INVALID_PRODUCT_PRICE:
    "Harga tidak valid. Harga promo harus antara Rp 1 dan harga normal.",
  INVALID_PRODUCT_ORDER: "Urutan tampil harus angka 0 sampai 100000.",
  INVALID_PRODUCT_BRAND:
    "Brand belum terdaftar di database. Jalankan ulang supabase/admin.sql.",
  INVALID_ADMIN_PHONE:
    "Nomor WhatsApp tidak valid. Gunakan nomor HP Indonesia, misalnya 0812xxxxxxxx.",
  PRODUCT_NOT_FOUND: "Produk tidak ditemukan. Muat ulang daftar produk.",
};

export function loadAdminSession(): AdminSession | null {
  if (typeof window === "undefined") return null;

  try {
    const session = JSON.parse(
      localStorage.getItem(SESSION_KEY) ?? "null",
    ) as AdminSession | null;

    if (!session?.token || new Date(session.expires_at) <= new Date()) {
      localStorage.removeItem(SESSION_KEY);
      return null;
    }

    return session;
  } catch {
    localStorage.removeItem(SESSION_KEY);
    return null;
  }
}

export function saveAdminSession(session: AdminSession) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearAdminSession() {
  localStorage.removeItem(SESSION_KEY);
}

async function callAdminRpc<T>(fn: string, params: Record<string, unknown>) {
  const { data, error } = await getSupabaseClient().rpc(fn, params);

  if (error) {
    if (error.message?.includes("UNAUTHORIZED") || error.code === "28000") {
      throw new AdminAuthError();
    }

    if (error.code === "PGRST202") {
      throw new Error(
        "Fungsi admin belum ada di database. Jalankan supabase/admin.sql di Supabase SQL Editor.",
      );
    }

    const known = Object.keys(ADMIN_ERROR_MESSAGES).find((key) =>
      error.message?.includes(key),
    );
    if (known) {
      throw new Error(ADMIN_ERROR_MESSAGES[known]);
    }

    if (error.code === "23514") {
      if (error.message?.includes("orders_status_check")) {
        throw new Error(
          "Database belum mengenal status Diproses/Selesai. Jalankan ulang supabase/admin.sql di Supabase SQL Editor.",
        );
      }
      throw new Error(
        error.message?.includes("brand_settings_brand_check")
          ? "Database masih memakai aturan brand lama. Jalankan ulang supabase/admin.sql di Supabase SQL Editor."
          : "Nilai tidak valid. Diskon harus 0 sampai 90.",
      );
    }

    console.error(`${fn} error:`, error);
    throw new Error("Permintaan gagal. Coba lagi sebentar.");
  }

  return data as T;
}

export async function adminLogin(username: string, password: string) {
  const result = await callAdminRpc<
    | { ok: true; token: string; username: string; expires_at: string }
    | { ok: false; error: "INVALID_CREDENTIALS" | "ACCOUNT_LOCKED" }
  >("admin_login", { p_username: username, p_password: password });

  if (!result.ok) {
    throw new Error(
      result.error === "ACCOUNT_LOCKED"
        ? "Terlalu banyak percobaan gagal. Coba lagi dalam 15 menit."
        : "Username atau password salah.",
    );
  }

  return {
    token: result.token,
    username: result.username,
    expires_at: result.expires_at,
  } satisfies AdminSession;
}

export async function adminLogout(token: string) {
  await callAdminRpc<null>("admin_logout", { p_token: token });
}

export async function adminMe(token: string) {
  return callAdminRpc<{ username: string } | null>("admin_me", {
    p_token: token,
  });
}

export async function adminUpdateBrand(
  token: string,
  brand: BrandKey,
  isVisible: boolean,
  discountPercent: number | null,
) {
  return callAdminRpc<BrandSetting>("admin_update_brand", {
    p_token: token,
    p_brand: brand,
    p_is_visible: isVisible,
    p_discount_percent: discountPercent,
  });
}

export async function adminUpdateStoreSettings(
  token: string,
  adminFee: number,
) {
  return callAdminRpc<StoreSettings>("admin_update_store_settings", {
    p_token: token,
    p_admin_fee: adminFee,
  });
}

/** phone boleh format bebas (08..., +62...), dinormalisasi di database. */
export async function adminUpdateAdminWhatsapp(token: string, phone: string) {
  return callAdminRpc<StoreSettings>("admin_update_admin_whatsapp", {
    p_token: token,
    p_phone: phone,
  });
}

const ADMIN_PRODUCT_COLUMNS =
  "id, product_id, brand, name, description, image_url, category, original_price, selling_price, is_active, has_options, display_order";

/**
 * Semua produk satu brand, termasuk yang nonaktif. Urutan sama dengan toko.
 * Tabel products boleh dibaca publik, jadi tidak perlu token.
 */
export async function adminListProducts(brand: BrandKey) {
  const { data, error } = await getSupabaseClient()
    .from("products")
    .select(ADMIN_PRODUCT_COLUMNS)
    .eq("brand", brand)
    .order("display_order", { ascending: true, nullsFirst: false })
    .order("id", { ascending: true });

  if (error) {
    console.error("adminListProducts error:", error);
    throw new Error("Daftar produk gagal dimuat. Coba lagi sebentar.");
  }

  return ((data ?? []) as AdminProduct[]).map(normalizeProduct);
}

/** Kolom di database bisa null; samakan default-nya dengan toProduct() di catalog.ts. */
function normalizeProduct(row: AdminProduct): AdminProduct {
  return {
    ...row,
    product_id: row.product_id ?? "",
    name: row.name ?? "",
    original_price: Number(row.original_price ?? 0),
    selling_price: Number(row.selling_price ?? 0),
    is_active: row.is_active ?? false,
    has_options: row.has_options ?? false,
  };
}

export async function adminUpdateProduct(
  token: string,
  id: number,
  input: AdminProductInput,
) {
  const row = await callAdminRpc<AdminProduct>("admin_update_product", {
    p_token: token,
    p_id: id,
    p_name: input.name,
    p_description: input.description,
    p_category: input.category,
    p_image_url: input.image_url,
    p_original_price: input.original_price,
    p_selling_price: input.selling_price,
    p_is_active: input.is_active,
    p_display_order: input.display_order,
  });

  return normalizeProduct(row);
}

/** Produk baru tanpa varian. Mengembalikan baris yang tersimpan (dengan id baru). */
export async function adminCreateProduct(
  token: string,
  brand: BrandKey,
  input: AdminProductInput,
) {
  const row = await callAdminRpc<AdminProduct>("admin_create_product", {
    p_token: token,
    p_brand: brand,
    p_name: input.name,
    p_description: input.description,
    p_category: input.category,
    p_image_url: input.image_url,
    p_original_price: input.original_price,
    p_selling_price: input.selling_price,
    p_is_active: input.is_active,
    p_display_order: input.display_order,
  });

  return normalizeProduct(row);
}

export async function adminSetProductActive(
  token: string,
  id: number,
  isActive: boolean,
) {
  const row = await callAdminRpc<AdminProduct>("admin_set_product_active", {
    p_token: token,
    p_id: id,
    p_is_active: isActive,
  });

  return normalizeProduct(row);
}

export async function adminDashboard(token: string, from: Date | null) {
  return callAdminRpc<DashboardData>("admin_dashboard", {
    p_token: token,
    p_from: from?.toISOString() ?? null,
  });
}

export async function adminListOrders(
  token: string,
  status: OrderStatus | null,
  from: Date | null,
) {
  return callAdminRpc<AdminOrder[]>("admin_list_orders", {
    p_token: token,
    p_status: status,
    p_from: from?.toISOString() ?? null,
    p_limit: 50,
  });
}

/** Batas p_limit di admin_search_orders (supabase/admin.sql), dipakai export. */
export const MAX_ORDER_EXPORT = 5000;

export type OrderSearchFilters = {
  from: Date | null;
  status: OrderStatus | null;
  brand: BrandKey | null;
  /** Nomor pesanan, nama pembeli, nomor HP, atau nama produk. */
  search: string;
};

export type AdminOrderPage = {
  /** Jumlah semua pesanan yang cocok dengan filter, bukan hanya halaman ini. */
  total: number;
  orders: AdminOrder[];
};

export async function adminSearchOrders(
  token: string,
  filters: OrderSearchFilters,
  offset: number,
  limit: number,
) {
  const page = await callAdminRpc<AdminOrderPage>("admin_search_orders", {
    p_token: token,
    p_from: filters.from?.toISOString() ?? null,
    p_status: filters.status,
    p_brand: filters.brand,
    p_search: filters.search.trim() || null,
    p_offset: offset,
    p_limit: limit,
  });

  return { total: Number(page?.total ?? 0), orders: page?.orders ?? [] };
}

export async function adminSetOrderStatus(
  token: string,
  orderId: number,
  status: OrderStatus,
) {
  return callAdminRpc<{ id: number; status: OrderStatus }>(
    "admin_set_order_status",
    { p_token: token, p_order_id: orderId, p_status: status },
  );
}
