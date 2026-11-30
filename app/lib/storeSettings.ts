import { getSupabaseClient } from "./supabase";

export type StoreSettings = {
  admin_fee: number;
  /** Nomor WhatsApp admin, format 628xxxxxxxxx. */
  admin_whatsapp: string;
  updated_at: string | null;
};

/** Sama dengan nilai awal store_settings di supabase/admin.sql. */
export const DEFAULT_ADMIN_FEE = 5000;
/** Sama dengan store_settings_admin_fee_check di supabase/admin.sql. */
export const MAX_ADMIN_FEE = 100_000;
/** Sama dengan default kolom store_settings.admin_whatsapp di supabase/admin.sql. */
export const DEFAULT_ADMIN_WHATSAPP = "6281586298430";

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  admin_fee: DEFAULT_ADMIN_FEE,
  admin_whatsapp: DEFAULT_ADMIN_WHATSAPP,
  updated_at: null,
};

const CACHE_TTL_MS = 30_000;

let cache: { at: number; promise: Promise<StoreSettings> } | null = null;
/** Nilai terakhir yang berhasil dimuat, dipakai kalau request berikutnya gagal. */
let lastKnown: StoreSettings | null = null;

async function fetchStoreSettings(): Promise<StoreSettings> {
  // select("*") agar toko tetap jalan walau kolom admin_whatsapp belum dibuat
  // (supabase/admin.sql belum dijalankan ulang).
  const { data, error } = await getSupabaseClient()
    .from("store_settings")
    .select("*")
    .maybeSingle();

  if (error) {
    throw new Error(`Gagal memuat pengaturan toko: ${error.message}`);
  }

  const phone =
    typeof data?.admin_whatsapp === "string" &&
    /^628\d{7,11}$/.test(data.admin_whatsapp)
      ? data.admin_whatsapp
      : DEFAULT_ADMIN_WHATSAPP;

  return {
    admin_fee: Number(data?.admin_fee ?? DEFAULT_ADMIN_FEE),
    admin_whatsapp: phone,
    updated_at: data?.updated_at ?? null,
  };
}

/**
 * Pengaturan toko (fee admin dan nomor WhatsApp admin), di-cache 30 detik.
 * Kalau gagal dimuat, dipakai nilai terakhir yang berhasil, lalu nilai bawaan.
 * Total yang ditagih tetap dihitung ulang oleh create_order di database.
 */
export async function getStoreSettings({ fresh = false } = {}) {
  if (fresh || !cache || Date.now() - cache.at > CACHE_TTL_MS) {
    const promise = fetchStoreSettings()
      .then((settings) => {
        lastKnown = settings;
        return settings;
      })
      .catch((error) => {
        console.error(error);
        cache = null;
        return lastKnown ?? DEFAULT_STORE_SETTINGS;
      });

    cache = { at: Date.now(), promise };
  }

  return cache.promise;
}

export function clearStoreSettingsCache() {
  cache = null;
}
