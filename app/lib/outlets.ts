import { BrandKey } from "../types/products";
import { Outlet, OutletLocation } from "../types/outlets";
import { getSupabaseClient } from "./supabase";

const OUTLET_COLUMNS = `
  id,
  brand,
  name,
  city_or_regency,
  city,
  regency,
  area,
  address,
  opening_hours_displayed,
  opening_hours,
  phone
`;

export async function getOutletsByBrand(brand: BrandKey) {
  const { data, error } = await getSupabaseClient()
    .from("outlets")
    .select(OUTLET_COLUMNS)
    .eq("brand", brand)
    .order("name", { ascending: true });

  if (error) {
    throw new Error(`Gagal memuat outlet: ${error.message}`);
  }

  return (data ?? []) as Outlet[];
}

/** Lokasi semua outlet (semua brand), untuk filter lokasi di Smart Promo Finder. */
export async function getOutletLocations() {
  const { data, error } = await getSupabaseClient()
    .from("outlets")
    .select("brand, name, city_or_regency, city, regency, area, address");

  if (error) {
    throw new Error(`Gagal memuat lokasi outlet: ${error.message}`);
  }

  return (data ?? []) as OutletLocation[];
}
