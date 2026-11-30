import { useEffect, useState } from "react";
import { getStoreSettings } from "./storeSettings";

/**
 * Link chat WhatsApp ke nomor admin (format 62...).
 * Nomornya diatur admin di tab Pengaturan (store_settings.admin_whatsapp).
 */
export function whatsappUrl(phone: string, text?: string) {
  const base = `https://api.whatsapp.com/send?phone=${phone}`;
  return text ? `${base}&text=${encodeURIComponent(text)}` : base;
}

/** Nomor WhatsApp admin dari pengaturan toko. null selama masih dimuat. */
export function useAdminWhatsapp() {
  const [phone, setPhone] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    getStoreSettings().then((settings) => {
      if (!cancelled) setPhone(settings.admin_whatsapp);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  return phone;
}
