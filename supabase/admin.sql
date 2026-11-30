-- Supabase / PostgreSQL
-- Admin Promoin: akun admin, sesi login, pengaturan brand, dan pencatatan pesanan.
--
-- Cara pakai:
--   1. Jalankan seluruh file ini di Supabase SQL Editor. Aman dijalankan ulang.
--   2. Buat akun admin pertama (ganti username dan password):
--
--        insert into public.admin_users (username, password_hash)
--        values ('admin', extensions.crypt('GANTI-PASSWORD-INI', extensions.gen_salt('bf')));
--
--   3. Buka /admin di aplikasi lalu login.
--
-- Keamanan tanpa service role:
--   - Semua tabel memakai RLS. Browser (publishable/anon key) hanya boleh MEMBACA
--     brand_settings, store_settings, dan products. Tabel admin, sesi, dan
--     pesanan tidak bisa diakses langsung.
--   - Perubahan hanya lewat fungsi RPC "security definer". Fungsi admin memeriksa
--     token sesi di admin_sessions sebelum menulis data (termasuk menambah
--     produk lewat admin_create_product).
--   - Password disimpan sebagai hash bcrypt. Token sesi disimpan sebagai hash SHA-256.
--   - Harga pesanan dihitung ulang di database, bukan dipercaya dari browser.
--   - Riwayat transaksi pembeli dibaca lewat get_customer_orders dengan token acak
--     per pesanan (disimpan di browser pembeli, di database hanya hash-nya).

begin;

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ============================================================
-- TABEL
-- ============================================================

create table if not exists public.admin_users (
    id bigint generated always as identity primary key,
    username text not null unique,
    password_hash text not null,
    failed_attempts integer not null default 0,
    locked_until timestamptz,
    created_at timestamptz not null default now(),

    constraint admin_users_username_check
        check (username = lower(username) and length(username) between 3 and 40)
);

create table if not exists public.admin_sessions (
    token_hash text primary key,
    admin_id bigint not null references public.admin_users (id) on delete cascade,
    expires_at timestamptz not null,
    created_at timestamptz not null default now()
);

create index if not exists admin_sessions_admin_id_idx
    on public.admin_sessions (admin_id);

create table if not exists public.brand_settings (
    brand text primary key,
    is_visible boolean not null default true,
    -- null = pakai selling_price dari tabel products
    -- 0    = tanpa diskon (harga normal)
    -- 1-90 = harga jual = harga normal x (100 - diskon)%, dibulatkan ke Rp 500
    discount_percent integer,
    updated_at timestamptz not null default now(),

    constraint brand_settings_discount_check
        check (discount_percent is null or discount_percent between 0 and 90)
);

-- Brand tidak dikunci ke daftar tetap agar brand baru di app/types/products.ts
-- (misalnya 'chagee') langsung bisa diatur dari admin.
alter table public.brand_settings
    drop constraint if exists brand_settings_brand_check;
alter table public.brand_settings
    drop constraint if exists brand_settings_brand_format_check;
alter table public.brand_settings
    add constraint brand_settings_brand_format_check
        check (brand ~ '^[a-z0-9_-]{2,30}$');

insert into public.brand_settings (brand)
values ('fore'), ('kopken'), ('tomoro'), ('starbuck'), ('chagee')
on conflict (brand) do nothing;

-- Pengaturan toko, hanya satu baris (id selalu true).
-- admin_fee dipakai create_order untuk pesanan baru. Pesanan lama tetap
-- menyimpan fee saat dibuat di kolom orders.admin_fee.
create table if not exists public.store_settings (
    id boolean primary key default true,
    admin_fee integer not null default 5000,
    updated_at timestamptz not null default now(),

    constraint store_settings_single_row check (id),
    constraint store_settings_admin_fee_check check (admin_fee between 0 and 100000)
);

insert into public.store_settings (id)
values (true)
on conflict (id) do nothing;

-- Nomor WhatsApp admin: tombol "Chat admin" di footer dan tujuan invoice
-- saat pembeli checkout. Format 628xxxxxxxxx, sama dengan orders.customer_phone.
-- Diubah dari tab Pengaturan lewat admin_update_admin_whatsapp.
alter table public.store_settings
    add column if not exists admin_whatsapp text not null default '6281586298430';

alter table public.store_settings
    drop constraint if exists store_settings_admin_whatsapp_check;
alter table public.store_settings
    add constraint store_settings_admin_whatsapp_check
        check (admin_whatsapp ~ '^628[0-9]{7,11}$');

create table if not exists public.orders (
    id bigint generated always as identity primary key,
    customer_name text not null,
    status text not null default 'new',
    subtotal integer not null,
    admin_fee integer not null,
    total integer not null,
    outlets jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),

    constraint orders_status_check
        check (status in ('new', 'paid', 'processing', 'done', 'cancelled'))
);

-- Alur status: new (menunggu bayar) -> paid (dibayar) -> processing (diproses)
-- -> done (selesai). cancelled = dibatalkan.
-- Constraint diperbarui untuk tabel lama yang hanya mengenal new/paid/cancelled.
alter table public.orders
    drop constraint if exists orders_status_check;
alter table public.orders
    add constraint orders_status_check
        check (status in ('new', 'paid', 'processing', 'done', 'cancelled'));

create index if not exists orders_created_at_idx on public.orders (created_at desc);
create index if not exists orders_status_idx on public.orders (status);

-- Kolom tambahan (aman untuk tabel orders yang sudah ada).
-- customer_phone   : nomor HP pembeli, dinormalisasi ke format 628xxxxxxxxx.
--                    Pesanan lama tetap null.
-- access_token_hash: hash SHA-256 token acak yang disimpan di browser pembeli.
--                    Dipakai get_customer_orders agar pembeli bisa melihat
--                    riwayat transaksinya sendiri tanpa login.
alter table public.orders add column if not exists customer_phone text;
alter table public.orders add column if not exists access_token_hash text;

alter table public.orders
    drop constraint if exists orders_customer_phone_check;
alter table public.orders
    add constraint orders_customer_phone_check
        check (customer_phone is null or customer_phone ~ '^628[0-9]{7,11}$');

create unique index if not exists orders_access_token_hash_idx
    on public.orders (access_token_hash)
    where access_token_hash is not null;

create table if not exists public.order_items (
    id bigint generated always as identity primary key,
    order_id bigint not null references public.orders (id) on delete cascade,
    product_id bigint not null,
    brand text not null,
    name text not null,
    qty integer not null,
    unit_price integer not null,
    subtotal integer not null,
    options jsonb not null default '[]'::jsonb,

    constraint order_items_qty_check check (qty between 1 and 99),
    constraint order_items_price_check check (unit_price >= 0)
);

create index if not exists order_items_order_id_idx on public.order_items (order_id);
create index if not exists order_items_brand_idx on public.order_items (brand);

-- ============================================================
-- RLS & HAK AKSES
-- ============================================================

alter table public.admin_users enable row level security;
alter table public.admin_sessions enable row level security;
alter table public.brand_settings enable row level security;
alter table public.store_settings enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

revoke all on public.admin_users, public.admin_sessions, public.orders, public.order_items
    from anon, authenticated;
revoke insert, update, delete, truncate on public.brand_settings from anon, authenticated;
grant select on public.brand_settings to anon, authenticated;

drop policy if exists "brand_settings_public_read" on public.brand_settings;
create policy "brand_settings_public_read"
    on public.brand_settings
    for select
    to anon, authenticated
    using (true);

-- Fee dan nomor WhatsApp admin dibaca publik agar keranjang dan footer
-- memakai nilai terbaru.
revoke insert, update, delete, truncate on public.store_settings from anon, authenticated;
grant select on public.store_settings to anon, authenticated;

drop policy if exists "store_settings_public_read" on public.store_settings;
create policy "store_settings_public_read"
    on public.store_settings
    for select
    to anon, authenticated
    using (true);

-- Tabel products dibuat di luar skrip ini. Browser hanya boleh membaca
-- (termasuk produk nonaktif, toko menyaringnya sendiri). Perubahan produk
-- hanya lewat admin_create_product, admin_update_product,
-- admin_set_product_active, dan admin_save_product_options.
alter table public.products enable row level security;
revoke insert, update, delete, truncate on public.products from anon, authenticated;
grant select on public.products to anon, authenticated;

drop policy if exists "products_public_read" on public.products;
create policy "products_public_read"
    on public.products
    for select
    to anon, authenticated
    using (true);

-- Pilihan produk (ukuran, gula, topping, dll.) juga dibuat di luar skrip ini.
-- Browser hanya boleh membaca. Perubahan hanya lewat admin_save_product_options.
alter table public.product_options enable row level security;
alter table public.option_values enable row level security;
revoke insert, update, delete, truncate on public.product_options, public.option_values
    from anon, authenticated;
grant select on public.product_options, public.option_values to anon, authenticated;

drop policy if exists "product_options_public_read" on public.product_options;
create policy "product_options_public_read"
    on public.product_options
    for select
    to anon, authenticated
    using (true);

drop policy if exists "option_values_public_read" on public.option_values;
create policy "option_values_public_read"
    on public.option_values
    for select
    to anon, authenticated
    using (true);

-- Produk baru dibuat lewat admin_create_product. Pastikan kolom id punya nilai
-- otomatis, dan sequence-nya tidak tertinggal dari id terbesar (bisa terjadi
-- kalau data awal diimpor lengkap dengan id). Aman dijalankan ulang.
do $$
declare
    v_sequence text;
begin
    if not exists (
        select 1
          from information_schema.columns c
         where c.table_schema = 'public'
           and c.table_name = 'products'
           and c.column_name = 'id'
           and (c.column_default is not null or c.is_identity = 'YES')
    ) then
        alter table public.products alter column id add generated by default as identity;
    end if;

    v_sequence := pg_get_serial_sequence('public.products', 'id');
    if v_sequence is not null then
        perform setval(
            v_sequence,
            greatest((select coalesce(max(p.id), 0) from public.products p), 1)
        );
    end if;
end;
$$;

-- ============================================================
-- HELPER (schema private, tidak bisa dipanggil dari browser)
-- ============================================================

create or replace function private.token_hash(p_token text)
returns text
language sql
immutable
set search_path = ''
as $$
    select encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
$$;

-- Harus sama dengan applyBrandPrice() di app/lib/brandSettings.ts
create or replace function private.brand_selling_price(
    p_original numeric,
    p_selling numeric,
    p_discount integer
)
returns integer
language sql
immutable
set search_path = ''
as $$
    select case
        when p_discount is null then round(coalesce(p_selling, 0))::integer
        when p_discount = 0 then round(coalesce(p_original, 0))::integer
        else least(
            round(coalesce(p_original, 0)),
            round((coalesce(p_original, 0) * (100 - p_discount)) / 50000) * 500
        )::integer
    end;
$$;

-- Harus sama dengan normalizePhone() di app/utils/phone.ts
-- "0812-3456-7890" / "+62 812 3456 7890" / "812..." -> "6281234567890"
create or replace function private.normalize_phone(p_phone text)
returns text
language sql
immutable
set search_path = ''
as $$
    select case
        when d like '62%' then d
        when d like '0%' then '62' || substr(d, 2)
        when d like '8%' then '62' || d
        else d
    end
    from (select regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g') as d) s;
$$;

create or replace function private.require_admin(p_token text)
returns bigint
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_admin_id bigint;
begin
    if p_token is null or length(p_token) < 32 then
        raise exception 'UNAUTHORIZED' using errcode = '28000';
    end if;

    select s.admin_id
      into v_admin_id
      from public.admin_sessions s
     where s.token_hash = private.token_hash(p_token)
       and s.expires_at > now();

    if v_admin_id is null then
        raise exception 'UNAUTHORIZED' using errcode = '28000';
    end if;

    return v_admin_id;
end;
$$;

-- Bentuk data produk yang dikembalikan RPC admin. Harus sama dengan
-- AdminProduct di app/lib/admin.ts.
create or replace function private.product_json(p public.products)
returns jsonb
language sql
stable
set search_path = ''
as $$
    select jsonb_build_object(
        'id', p.id,
        'product_id', p.product_id,
        'brand', p.brand,
        'name', p.name,
        'description', p.description,
        'image_url', p.image_url,
        'category', p.category,
        'original_price', p.original_price,
        'selling_price', p.selling_price,
        'is_active', p.is_active,
        'has_options', p.has_options,
        'display_order', p.display_order
    );
$$;

-- Semua grup pilihan satu produk beserta isinya. Harus sama dengan
-- AdminProductOption di app/lib/admin.ts.
-- ::text dipakai agar cocok baik kolomnya bertipe uuid maupun text.
create or replace function private.product_options_json(p_product_code text)
returns jsonb
language sql
stable
set search_path = ''
as $$
    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'id', po.id,
                       'name', po.name,
                       'input_type', po.input_type,
                       'is_required', coalesce(po.is_required, false),
                       'max_selections', po.max_selections,
                       'display_order', po.display_order,
                       'values', coalesce(
                           (
                               select jsonb_agg(
                                          jsonb_build_object(
                                              'id', ov.id,
                                              'value', ov.value,
                                              'price', coalesce(ov.price_modifier, 0),
                                              'display_order', ov.display_order
                                          )
                                          order by ov.display_order nulls last, ov.value
                                      )
                                 from public.option_values ov
                                where ov.option_id = po.id
                           ),
                           '[]'::jsonb
                       )
                   )
                   order by po.display_order nulls last, po.name
               ),
               '[]'::jsonb
           )
      from public.product_options po
     where po.product_id::text = p_product_code;
$$;

revoke all on function private.token_hash(text) from public, anon, authenticated;
revoke all on function private.product_json(public.products) from public, anon, authenticated;
revoke all on function private.product_options_json(text) from public, anon, authenticated;
revoke all on function private.brand_selling_price(numeric, numeric, integer)
    from public, anon, authenticated;
revoke all on function private.require_admin(text) from public, anon, authenticated;
revoke all on function private.normalize_phone(text) from public, anon, authenticated;

-- ============================================================
-- RPC: LOGIN / LOGOUT / SESI
-- ============================================================

-- Mengembalikan { ok, token, username, expires_at } atau { ok: false, error }.
-- Error dikembalikan sebagai data (bukan exception) agar hitungan gagal login tersimpan.
create or replace function public.admin_login(p_username text, p_password text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
    v_user public.admin_users%rowtype;
    v_attempts integer;
    v_token text;
    v_expires timestamptz := now() + interval '7 days';
begin
    select *
      into v_user
      from public.admin_users
     where username = lower(trim(coalesce(p_username, '')));

    if not found then
        -- Samakan waktu respons agar username tidak mudah ditebak.
        perform extensions.crypt(coalesce(p_password, ''), extensions.gen_salt('bf'));
        return jsonb_build_object('ok', false, 'error', 'INVALID_CREDENTIALS');
    end if;

    if v_user.locked_until is not null and v_user.locked_until > now() then
        return jsonb_build_object(
            'ok', false,
            'error', 'ACCOUNT_LOCKED',
            'locked_until', v_user.locked_until
        );
    end if;

    v_attempts := case
        when v_user.locked_until is not null then 0
        else v_user.failed_attempts
    end;

    if v_user.password_hash <> extensions.crypt(coalesce(p_password, ''), v_user.password_hash) then
        update public.admin_users
           set failed_attempts = v_attempts + 1,
               locked_until = case
                   when v_attempts + 1 >= 5 then now() + interval '15 minutes'
                   else null
               end
         where id = v_user.id;

        return jsonb_build_object('ok', false, 'error', 'INVALID_CREDENTIALS');
    end if;

    update public.admin_users
       set failed_attempts = 0,
           locked_until = null
     where id = v_user.id;

    delete from public.admin_sessions where expires_at <= now();

    v_token := encode(extensions.gen_random_bytes(32), 'hex');

    insert into public.admin_sessions (token_hash, admin_id, expires_at)
    values (private.token_hash(v_token), v_user.id, v_expires);

    return jsonb_build_object(
        'ok', true,
        'token', v_token,
        'username', v_user.username,
        'expires_at', v_expires
    );
end;
$$;

create or replace function public.admin_logout(p_token text)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
    delete from public.admin_sessions where token_hash = private.token_hash(p_token);
$$;

create or replace function public.admin_me(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_admin_id bigint := private.require_admin(p_token);
begin
    return (
        select jsonb_build_object('username', u.username)
          from public.admin_users u
         where u.id = v_admin_id
    );
end;
$$;

-- ============================================================
-- RPC: PENGATURAN BRAND
-- ============================================================

create or replace function public.admin_update_brand(
    p_token text,
    p_brand text,
    p_is_visible boolean,
    p_discount_percent integer
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
    v_row public.brand_settings%rowtype;
begin
    perform private.require_admin(p_token);

    if p_is_visible is null then
        raise exception 'INVALID_INPUT' using errcode = '22023';
    end if;

    insert into public.brand_settings (brand, is_visible, discount_percent, updated_at)
    values (p_brand, p_is_visible, p_discount_percent, now())
    on conflict (brand) do update
        set is_visible = excluded.is_visible,
            discount_percent = excluded.discount_percent,
            updated_at = now()
    returning * into v_row;

    return to_jsonb(v_row);
end;
$$;

-- ============================================================
-- RPC: PENGATURAN TOKO (FEE ADMIN)
-- ============================================================

create or replace function public.admin_update_store_settings(
    p_token text,
    p_admin_fee integer
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
    v_row public.store_settings%rowtype;
begin
    perform private.require_admin(p_token);

    if p_admin_fee is null or p_admin_fee < 0 or p_admin_fee > 100000 then
        raise exception 'INVALID_INPUT' using errcode = '22023';
    end if;

    insert into public.store_settings (id, admin_fee, updated_at)
    values (true, p_admin_fee, now())
    on conflict (id) do update
        set admin_fee = excluded.admin_fee,
            updated_at = now()
    returning * into v_row;

    return jsonb_build_object(
        'admin_fee', v_row.admin_fee,
        'admin_whatsapp', v_row.admin_whatsapp,
        'updated_at', v_row.updated_at
    );
end;
$$;

-- Mengganti nomor WhatsApp admin. Format bebas (08..., +62..., 62...),
-- dinormalisasi ke 628xxxxxxxxx. Harus sama dengan isValidPhone() di
-- app/utils/phone.ts.
create or replace function public.admin_update_admin_whatsapp(
    p_token text,
    p_phone text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
    v_phone text := private.normalize_phone(p_phone);
    v_row public.store_settings%rowtype;
begin
    perform private.require_admin(p_token);

    if v_phone !~ '^628[0-9]{7,11}$' then
        raise exception 'INVALID_ADMIN_PHONE' using errcode = '22023';
    end if;

    insert into public.store_settings (id, admin_whatsapp, updated_at)
    values (true, v_phone, now())
    on conflict (id) do update
        set admin_whatsapp = excluded.admin_whatsapp,
            updated_at = now()
    returning * into v_row;

    return jsonb_build_object(
        'admin_fee', v_row.admin_fee,
        'admin_whatsapp', v_row.admin_whatsapp,
        'updated_at', v_row.updated_at
    );
end;
$$;

-- ============================================================
-- RPC: PRODUK
-- ============================================================

-- Mengubah data produk. product_id, brand, dan has_options tidak diubah di sini
-- karena terhubung ke product_options dan option_values.
-- Aturan validasi harus sama dengan validateProductDraft() di
-- app/admin/_components/ProductEditor.tsx.
create or replace function public.admin_update_product(
    p_token text,
    p_id bigint,
    p_name text,
    p_description text,
    p_category text,
    p_image_url text,
    p_original_price integer,
    p_selling_price integer,
    p_is_active boolean,
    p_display_order integer
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
    v_name text := trim(coalesce(p_name, ''));
    v_description text := nullif(trim(coalesce(p_description, '')), '');
    v_category text := nullif(trim(coalesce(p_category, '')), '');
    v_image_url text := trim(coalesce(p_image_url, ''));
    v_result jsonb;
begin
    perform private.require_admin(p_token);

    if length(v_name) < 1 or length(v_name) > 120 then
        raise exception 'INVALID_PRODUCT_NAME' using errcode = '22023';
    end if;

    if length(coalesce(v_description, '')) > 1000 then
        raise exception 'INVALID_PRODUCT_DESCRIPTION' using errcode = '22023';
    end if;

    if length(coalesce(v_category, '')) > 60 then
        raise exception 'INVALID_PRODUCT_CATEGORY' using errcode = '22023';
    end if;

    if v_image_url !~ '^https://[^[:space:]]+$' or length(v_image_url) > 1000 then
        raise exception 'INVALID_PRODUCT_IMAGE' using errcode = '22023';
    end if;

    if p_original_price is null or p_original_price < 1 or p_original_price > 10000000
       or p_selling_price is null or p_selling_price < 1
       or p_selling_price > p_original_price then
        raise exception 'INVALID_PRODUCT_PRICE' using errcode = '22023';
    end if;

    if p_display_order is not null and (p_display_order < 0 or p_display_order > 100000) then
        raise exception 'INVALID_PRODUCT_ORDER' using errcode = '22023';
    end if;

    if p_is_active is null then
        raise exception 'INVALID_INPUT' using errcode = '22023';
    end if;

    update public.products p
       set name = v_name,
           description = v_description,
           category = v_category,
           image_url = v_image_url,
           original_price = p_original_price,
           selling_price = p_selling_price,
           is_active = p_is_active,
           display_order = p_display_order
     where p.id = p_id
    returning private.product_json(p) into v_result;

    if v_result is null then
        raise exception 'PRODUCT_NOT_FOUND' using errcode = 'P0002';
    end if;

    return v_result;
end;
$$;

-- Menambah produk baru ke satu brand. Produk baru dibuat tanpa varian
-- (has_options = false). Validasi sama dengan admin_update_product dan
-- validateProductDraft() di app/admin/_components/ProductEditor.tsx.
create or replace function public.admin_create_product(
    p_token text,
    p_brand text,
    p_name text,
    p_description text,
    p_category text,
    p_image_url text,
    p_original_price integer,
    p_selling_price integer,
    p_is_active boolean,
    p_display_order integer
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
    v_name text := trim(coalesce(p_name, ''));
    v_description text := nullif(trim(coalesce(p_description, '')), '');
    v_category text := nullif(trim(coalesce(p_category, '')), '');
    v_image_url text := trim(coalesce(p_image_url, ''));
    v_fields_format text;
    v_result jsonb;
begin
    perform private.require_admin(p_token);

    -- Brand harus sudah terdaftar di brand_settings (lihat insert di atas).
    if p_brand is null
       or not exists (select 1 from public.brand_settings bs where bs.brand = p_brand) then
        raise exception 'INVALID_PRODUCT_BRAND' using errcode = '22023';
    end if;

    if length(v_name) < 1 or length(v_name) > 120 then
        raise exception 'INVALID_PRODUCT_NAME' using errcode = '22023';
    end if;

    if length(coalesce(v_description, '')) > 1000 then
        raise exception 'INVALID_PRODUCT_DESCRIPTION' using errcode = '22023';
    end if;

    if length(coalesce(v_category, '')) > 60 then
        raise exception 'INVALID_PRODUCT_CATEGORY' using errcode = '22023';
    end if;

    if v_image_url !~ '^https://[^[:space:]]+$' or length(v_image_url) > 1000 then
        raise exception 'INVALID_PRODUCT_IMAGE' using errcode = '22023';
    end if;

    if p_original_price is null or p_original_price < 1 or p_original_price > 10000000
       or p_selling_price is null or p_selling_price < 1
       or p_selling_price > p_original_price then
        raise exception 'INVALID_PRODUCT_PRICE' using errcode = '22023';
    end if;

    if p_display_order is not null and (p_display_order < 0 or p_display_order > 100000) then
        raise exception 'INVALID_PRODUCT_ORDER' using errcode = '22023';
    end if;

    if p_is_active is null then
        raise exception 'INVALID_INPUT' using errcode = '22023';
    end if;

    -- Ikuti format data pesanan produk lain di brand yang sama.
    select p.fields_format
      into v_fields_format
      from public.products p
     where p.brand = p_brand
       and p.fields_format is not null
     limit 1;

    insert into public.products as p (
        product_id, brand, name, description, category, image_url,
        original_price, selling_price, is_active, has_options,
        fields_format, display_order
    )
    values (
        pg_catalog.gen_random_uuid(), p_brand, v_name, v_description, v_category, v_image_url,
        p_original_price, p_selling_price, p_is_active, false,
        v_fields_format, p_display_order
    )
    returning private.product_json(p) into v_result;

    return v_result;
end;
$$;

-- Menyimpan pilihan produk (ukuran, gula, topping, dll.) dari halaman edit produk.
-- p_options = keadaan akhir grup yang DIPERTAHANKAN, urutannya bebas:
--   [{ id, is_required, values: [{ id, price }] }]
-- Grup yang tidak dikirim dihapus beserta isinya. Pilihan yang tidak dikirim
-- di dalam grup juga dihapus. Grup minimal punya satu pilihan.
-- Nama, tipe, dan urutan tidak diubah di sini (create_order mencocokkan nama).
-- Mengembalikan { product, options } dengan data terbaru.
create or replace function public.admin_save_product_options(
    p_token text,
    p_product_id bigint,
    p_options jsonb
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
    v_code text;
    v_group jsonb;
    v_value jsonb;
    v_group_id text;
    v_group_ids text[] := '{}';
    v_value_ids text[];
    v_price numeric;
    v_product jsonb;
begin
    perform private.require_admin(p_token);

    select p.product_id::text
      into v_code
      from public.products p
     where p.id = p_product_id;

    if v_code is null then
        raise exception 'PRODUCT_NOT_FOUND' using errcode = 'P0002';
    end if;

    if jsonb_typeof(p_options) is distinct from 'array'
       or jsonb_array_length(p_options) > 100 then
        raise exception 'INVALID_PRODUCT_OPTIONS' using errcode = '22023';
    end if;

    for v_group in select value from jsonb_array_elements(p_options) loop
        v_group_id := v_group ->> 'id';

        -- Grup harus milik produk ini dan tidak dikirim dua kali. Kalau tidak,
        -- data di layar admin sudah kedaluwarsa.
        if jsonb_typeof(v_group -> 'id') is distinct from 'string'
           or jsonb_typeof(v_group -> 'is_required') is distinct from 'boolean'
           or jsonb_typeof(v_group -> 'values') is distinct from 'array'
           or jsonb_array_length(v_group -> 'values') = 0
           or v_group_id = any (v_group_ids)
           or not exists (
               select 1
                 from public.product_options po
                where po.id::text = v_group_id
                  and po.product_id::text = v_code
           ) then
            raise exception 'INVALID_PRODUCT_OPTIONS' using errcode = '22023';
        end if;

        v_value_ids := '{}';

        for v_value in select value from jsonb_array_elements(v_group -> 'values') loop
            if jsonb_typeof(v_value -> 'id') is distinct from 'string'
               or jsonb_typeof(v_value -> 'price') is distinct from 'number'
               or (v_value ->> 'id') = any (v_value_ids)
               or not exists (
                   select 1
                     from public.option_values ov
                    where ov.id::text = v_value ->> 'id'
                      and ov.option_id::text = v_group_id
               ) then
                raise exception 'INVALID_PRODUCT_OPTIONS' using errcode = '22023';
            end if;

            v_price := (v_value ->> 'price')::numeric;
            if v_price <> trunc(v_price) or v_price < 0 or v_price > 1000000 then
                raise exception 'INVALID_OPTION_PRICE' using errcode = '22023';
            end if;

            update public.option_values ov
               set price_modifier = v_price
             where ov.id::text = v_value ->> 'id';

            v_value_ids := array_append(v_value_ids, v_value ->> 'id');
        end loop;

        delete from public.option_values ov
         where ov.option_id::text = v_group_id
           and not (ov.id::text = any (v_value_ids));

        update public.product_options po
           set is_required = (v_group ->> 'is_required')::boolean
         where po.id::text = v_group_id;

        v_group_ids := array_append(v_group_ids, v_group_id);
    end loop;

    -- Grup yang tidak dikirim dihapus beserta pilihannya.
    delete from public.option_values ov
     using public.product_options po
     where ov.option_id = po.id
       and po.product_id::text = v_code
       and not (po.id::text = any (v_group_ids));

    delete from public.product_options po
     where po.product_id::text = v_code
       and not (po.id::text = any (v_group_ids));

    update public.products p
       set has_options = exists (
               select 1
                 from public.product_options po
                where po.product_id::text = v_code
           )
     where p.id = p_product_id
    returning private.product_json(p) into v_product;

    return jsonb_build_object(
        'product', v_product,
        'options', private.product_options_json(v_code)
    );
end;
$$;

-- Tampilkan atau sembunyikan satu produk tanpa mengubah data lainnya.
create or replace function public.admin_set_product_active(
    p_token text,
    p_id bigint,
    p_is_active boolean
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
    v_result jsonb;
begin
    perform private.require_admin(p_token);

    if p_is_active is null then
        raise exception 'INVALID_INPUT' using errcode = '22023';
    end if;

    update public.products p
       set is_active = p_is_active
     where p.id = p_id
    returning private.product_json(p) into v_result;

    if v_result is null then
        raise exception 'PRODUCT_NOT_FOUND' using errcode = 'P0002';
    end if;

    return v_result;
end;
$$;

-- ============================================================
-- RPC: DASHBOARD & PESANAN
-- ============================================================

-- Penjualan dihitung dari pesanan yang sudah dibayar: paid, processing, done.
create or replace function public.admin_dashboard(p_token text, p_from timestamptz default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_totals jsonb;
    v_brands jsonb;
begin
    perform private.require_admin(p_token);

    select jsonb_build_object(
               'paid_orders',
                   count(*) filter (where o.status in ('paid', 'processing', 'done')),
               'paid_revenue',
                   coalesce(sum(o.total) filter (where o.status in ('paid', 'processing', 'done')), 0),
               'status_counts', jsonb_build_object(
                   'new', count(*) filter (where o.status = 'new'),
                   'paid', count(*) filter (where o.status = 'paid'),
                   'processing', count(*) filter (where o.status = 'processing'),
                   'done', count(*) filter (where o.status = 'done'),
                   'cancelled', count(*) filter (where o.status = 'cancelled')
               )
           )
      into v_totals
      from public.orders o
     where p_from is null or o.created_at >= p_from;

    select coalesce(jsonb_agg(to_jsonb(b) order by b.revenue desc), '[]'::jsonb)
      into v_brands
      from (
          select i.brand,
                 count(distinct o.id) as paid_orders,
                 sum(i.qty) as cups,
                 sum(i.subtotal) as revenue
            from public.order_items i
            join public.orders o on o.id = i.order_id
           where o.status in ('paid', 'processing', 'done')
             and (p_from is null or o.created_at >= p_from)
           group by i.brand
      ) b;

    return jsonb_build_object('totals', v_totals, 'brands', v_brands);
end;
$$;

create or replace function public.admin_list_orders(
    p_token text,
    p_status text default null,
    p_from timestamptz default null,
    p_limit integer default 30
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
    perform private.require_admin(p_token);

    return (
        select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb)
          from (
              select o.id,
                     o.customer_name,
                     o.customer_phone,
                     o.status,
                     o.subtotal,
                     o.admin_fee,
                     o.total,
                     o.outlets,
                     o.created_at,
                     (
                         select coalesce(
                                    jsonb_agg(
                                        jsonb_build_object(
                                            'brand', i.brand,
                                            'name', i.name,
                                            'qty', i.qty,
                                            'unit_price', i.unit_price,
                                            'subtotal', i.subtotal,
                                            'options', i.options
                                        )
                                        order by i.id
                                    ),
                                    '[]'::jsonb
                                )
                           from public.order_items i
                          where i.order_id = o.id
                     ) as items
                from public.orders o
               where (p_status is null or o.status = p_status)
                 and (p_from is null or o.created_at >= p_from)
               order by o.created_at desc
               limit least(greatest(coalesce(p_limit, 30), 1), 100)
          ) x
    );
end;
$$;

-- Tabel "Semua" di admin: pencarian, filter brand/status, dan halaman.
-- p_search cocok dengan nomor pesanan ("123" atau "#123"), nama pembeli,
-- nomor HP (format bebas, minimal 4 digit), atau nama produk.
-- p_brand: pesanan yang punya minimal satu item dari brand itu.
-- Mengembalikan { total, orders }. total = jumlah semua yang cocok.
-- p_limit maks. 5000 (dipakai export Excel, lihat MAX_ORDER_EXPORT di app/lib/admin.ts).
create or replace function public.admin_search_orders(
    p_token text,
    p_from timestamptz default null,
    p_status text default null,
    p_brand text default null,
    p_search text default null,
    p_offset integer default 0,
    p_limit integer default 20
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_term text := nullif(lower(trim(coalesce(p_search, ''))), '');
    v_digits text := regexp_replace(coalesce(p_search, ''), '[^0-9]', '', 'g');
    v_order_id bigint;
    v_phone text;
    v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 5000);
    v_offset integer := greatest(coalesce(p_offset, 0), 0);
    v_total bigint;
    v_orders jsonb;
begin
    perform private.require_admin(p_token);

    if v_term is not null and length(v_term) > 80 then
        raise exception 'INVALID_INPUT' using errcode = '22023';
    end if;

    if v_term ~ '^#?[0-9]{1,15}$' then
        v_order_id := ltrim(v_term, '#')::bigint;
    end if;

    -- "0812..." disimpan sebagai "62812...".
    if length(v_digits) >= 4 then
        v_phone := case
            when v_digits like '0%' then '62' || substr(v_digits, 2)
            else v_digits
        end;
    end if;

    with filtered as (
        select o.id, o.created_at
          from public.orders o
         where (p_from is null or o.created_at >= p_from)
           and (p_status is null or o.status = p_status)
           and (
               p_brand is null
               or exists (
                   select 1
                     from public.order_items i
                    where i.order_id = o.id
                      and i.brand = p_brand
               )
           )
           and (
               v_term is null
               or o.id = v_order_id
               -- position() dipakai agar % dan _ dari input tidak jadi wildcard.
               or position(v_term in lower(o.customer_name)) > 0
               or (v_phone is not null
                   and position(v_phone in coalesce(o.customer_phone, '')) > 0)
               or exists (
                   select 1
                     from public.order_items i
                    where i.order_id = o.id
                      and position(v_term in lower(i.name)) > 0
               )
           )
    ),
    page as (
        select f.id
          from filtered f
         order by f.created_at desc, f.id desc
         limit v_limit
        offset v_offset
    )
    select (select count(*) from filtered),
           (
               select coalesce(
                          jsonb_agg(to_jsonb(x) order by x.created_at desc, x.id desc),
                          '[]'::jsonb
                      )
                 from (
                     select o.id,
                            o.customer_name,
                            o.customer_phone,
                            o.status,
                            o.subtotal,
                            o.admin_fee,
                            o.total,
                            o.outlets,
                            o.created_at,
                            (
                                select coalesce(
                                           jsonb_agg(
                                               jsonb_build_object(
                                                   'brand', i.brand,
                                                   'name', i.name,
                                                   'qty', i.qty,
                                                   'unit_price', i.unit_price,
                                                   'subtotal', i.subtotal,
                                                   'options', i.options
                                               )
                                               order by i.id
                                           ),
                                           '[]'::jsonb
                                       )
                                  from public.order_items i
                                 where i.order_id = o.id
                            ) as items
                       from public.orders o
                       join page p on p.id = o.id
                 ) x
           )
      into v_total, v_orders;

    return jsonb_build_object('total', v_total, 'orders', v_orders);
end;
$$;

create or replace function public.admin_set_order_status(
    p_token text,
    p_order_id bigint,
    p_status text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
    v_status text;
begin
    perform private.require_admin(p_token);

    if p_status is null
       or p_status not in ('new', 'paid', 'processing', 'done', 'cancelled') then
        raise exception 'INVALID_STATUS' using errcode = '22023';
    end if;

    update public.orders
       set status = p_status,
           updated_at = now()
     where id = p_order_id
    returning status into v_status;

    if v_status is null then
        raise exception 'ORDER_NOT_FOUND' using errcode = 'P0002';
    end if;

    return jsonb_build_object('id', p_order_id, 'status', v_status);
end;
$$;

-- ============================================================
-- RPC: CHECKOUT (dipanggil pembeli)
-- ============================================================

-- Versi lama tanpa nomor HP diganti oleh versi di bawah.
drop function if exists public.create_order(text, jsonb, jsonb);

-- p_customer_phone: nomor HP bebas format (08..., +62..., 62...), dinormalisasi di sini.
-- p_items: [{ product_id, qty, unit_price, options: [{ name, value }] }]
-- p_outlets: { "<brand>": <outlet_id>, ... }
-- Mengembalikan { ok: true, order_id, subtotal, admin_fee, total, access_token }
-- atau { ok: false, error, ... }.
-- access_token hanya dikembalikan sekali dan disimpan browser untuk riwayat transaksi.
create or replace function public.create_order(
    p_customer_name text,
    p_customer_phone text,
    p_items jsonb,
    p_outlets jsonb
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
    v_admin_fee integer;
    v_name text := trim(coalesce(p_customer_name, ''));
    v_phone text := private.normalize_phone(p_customer_phone);
    v_access_token text;
    v_item jsonb;
    v_option jsonb;
    v_qty_raw numeric;
    v_qty integer;
    v_product_id bigint;
    v_product_code text;
    v_brand text;
    v_product_name text;
    v_original numeric;
    v_selling numeric;
    v_active boolean;
    v_visible boolean;
    v_discount integer;
    v_option_price numeric;
    v_option_total integer;
    v_unit integer;
    v_lines jsonb := '[]'::jsonb;
    v_subtotal integer := 0;
    v_hidden text[] := '{}';
    v_inactive text[] := '{}';
    v_changed text[] := '{}';
    v_outlets jsonb := '{}'::jsonb;
    v_outlet_key text;
    v_outlet_value jsonb;
    v_outlet_name text;
    v_order_id bigint;
begin
    if length(v_name) < 2 or length(v_name) > 80 then
        return jsonb_build_object('ok', false, 'error', 'INVALID_NAME');
    end if;

    if v_phone !~ '^628[0-9]{7,11}$' then
        return jsonb_build_object('ok', false, 'error', 'INVALID_PHONE');
    end if;

    if jsonb_typeof(p_items) is distinct from 'array'
       or jsonb_array_length(p_items) = 0
       or jsonb_array_length(p_items) > 50 then
        return jsonb_build_object('ok', false, 'error', 'INVALID_ITEMS');
    end if;

    for v_item in select value from jsonb_array_elements(p_items) loop
        if jsonb_typeof(v_item -> 'product_id') is distinct from 'number'
           or jsonb_typeof(v_item -> 'qty') is distinct from 'number'
           or jsonb_typeof(v_item -> 'unit_price') is distinct from 'number' then
            return jsonb_build_object('ok', false, 'error', 'INVALID_ITEMS');
        end if;

        v_qty_raw := (v_item ->> 'qty')::numeric;
        if v_qty_raw <> trunc(v_qty_raw) or v_qty_raw < 1 or v_qty_raw > 99 then
            return jsonb_build_object('ok', false, 'error', 'INVALID_ITEMS');
        end if;
        v_qty := v_qty_raw::integer;
        v_product_id := (v_item ->> 'product_id')::bigint;

        select p.product_id, p.brand, p.name, p.original_price, p.selling_price,
               coalesce(p.is_active, false)
          into v_product_code, v_brand, v_product_name, v_original, v_selling,
               v_active
          from public.products p
         where p.id = v_product_id;

        if not found then
            return jsonb_build_object('ok', false, 'error', 'INVALID_ITEMS');
        end if;

        -- Produk yang disembunyikan admin tidak bisa dipesan lagi.
        if not v_active then
            if not (coalesce(v_product_name, '') = any (v_inactive)) then
                v_inactive := array_append(v_inactive, coalesce(v_product_name, ''));
            end if;
            continue;
        end if;

        v_visible := true;
        v_discount := null;
        select bs.is_visible, bs.discount_percent
          into v_visible, v_discount
          from public.brand_settings bs
         where bs.brand = v_brand;
        v_visible := coalesce(v_visible, true);

        if not v_visible then
            if not (coalesce(v_brand, '') = any (v_hidden)) then
                v_hidden := array_append(v_hidden, coalesce(v_brand, ''));
            end if;
            continue;
        end if;

        v_option_total := 0;

        if jsonb_typeof(v_item -> 'options') = 'array' then
            for v_option in select value from jsonb_array_elements(v_item -> 'options') loop
                select ov.price_modifier
                  into v_option_price
                  from public.option_values ov
                  join public.product_options po on po.id = ov.option_id
                 where po.product_id = v_product_code
                   and po.name = v_option ->> 'name'
                   and ov.value = v_option ->> 'value'
                 limit 1;

                -- Pilihan sudah dihapus admin setelah masuk keranjang.
                if not found then
                    return jsonb_build_object(
                        'ok', false,
                        'error', 'INVALID_OPTIONS',
                        'items', jsonb_build_array(coalesce(v_product_name, ''))
                    );
                end if;

                v_option_total := v_option_total + round(coalesce(v_option_price, 0))::integer;
            end loop;
        end if;

        v_unit := private.brand_selling_price(v_original, v_selling, v_discount) + v_option_total;

        if (v_item ->> 'unit_price')::numeric <> v_unit then
            v_changed := array_append(v_changed, coalesce(v_product_name, ''));
        end if;

        v_subtotal := v_subtotal + v_unit * v_qty;
        v_lines := v_lines || jsonb_build_array(
            jsonb_build_object(
                'product_id', v_product_id,
                'brand', coalesce(v_brand, ''),
                'name', coalesce(v_product_name, ''),
                'qty', v_qty,
                'unit_price', v_unit,
                'subtotal', v_unit * v_qty,
                'options', coalesce(
                    (
                        select jsonb_agg(
                                   jsonb_build_object(
                                       'name', o.value ->> 'name',
                                       'value', o.value ->> 'value'
                                   )
                               )
                          from jsonb_array_elements(
                                   case when jsonb_typeof(v_item -> 'options') = 'array'
                                        then v_item -> 'options'
                                        else '[]'::jsonb
                                   end
                               ) o
                    ),
                    '[]'::jsonb
                )
            )
        );
    end loop;

    if array_length(v_hidden, 1) > 0 then
        return jsonb_build_object('ok', false, 'error', 'BRAND_HIDDEN', 'brands', to_jsonb(v_hidden));
    end if;

    if array_length(v_inactive, 1) > 0 then
        return jsonb_build_object('ok', false, 'error', 'PRODUCT_INACTIVE', 'items', to_jsonb(v_inactive));
    end if;

    if array_length(v_changed, 1) > 0 then
        return jsonb_build_object('ok', false, 'error', 'PRICE_CHANGED', 'items', to_jsonb(v_changed));
    end if;

    if jsonb_typeof(p_outlets) = 'object' then
        for v_outlet_key, v_outlet_value in select key, value from jsonb_each(p_outlets) loop
            if jsonb_typeof(v_outlet_value) is distinct from 'number' then
                return jsonb_build_object('ok', false, 'error', 'INVALID_OUTLET');
            end if;

            select ot.name
              into v_outlet_name
              from public.outlets ot
             where ot.id = (v_outlet_value #>> '{}')::bigint
               and ot.brand = v_outlet_key;

            if not found then
                return jsonb_build_object('ok', false, 'error', 'INVALID_OUTLET');
            end if;

            v_outlets := v_outlets || jsonb_build_object(
                v_outlet_key,
                jsonb_build_object('id', (v_outlet_value #>> '{}')::bigint, 'name', v_outlet_name)
            );
        end loop;
    end if;

    -- Fee diatur admin di store_settings. 5000 hanya cadangan jika barisnya hilang.
    select s.admin_fee
      into v_admin_fee
      from public.store_settings s
     where s.id;
    v_admin_fee := coalesce(v_admin_fee, 5000);

    v_access_token := encode(extensions.gen_random_bytes(32), 'hex');

    insert into public.orders (
        customer_name, customer_phone, subtotal, admin_fee, total, outlets, access_token_hash
    )
    values (
        v_name, v_phone, v_subtotal, v_admin_fee, v_subtotal + v_admin_fee, v_outlets,
        private.token_hash(v_access_token)
    )
    returning id into v_order_id;

    insert into public.order_items (order_id, product_id, brand, name, qty, unit_price, subtotal, options)
    select v_order_id,
           (line ->> 'product_id')::bigint,
           line ->> 'brand',
           line ->> 'name',
           (line ->> 'qty')::integer,
           (line ->> 'unit_price')::integer,
           (line ->> 'subtotal')::integer,
           line -> 'options'
      from jsonb_array_elements(v_lines) line;

    return jsonb_build_object(
        'ok', true,
        'order_id', v_order_id,
        'subtotal', v_subtotal,
        'admin_fee', v_admin_fee,
        'total', v_subtotal + v_admin_fee,
        'access_token', v_access_token
    );
end;
$$;

-- ============================================================
-- RPC: RIWAYAT TRANSAKSI (dipanggil pembeli)
-- ============================================================

-- p_tokens: access_token dari create_order yang disimpan di browser (maks. 50).
-- Hanya pesanan dengan token yang cocok yang dikembalikan, sehingga pembeli
-- tidak bisa melihat pesanan orang lain dengan menebak nomor pesanan.
create or replace function public.get_customer_orders(p_tokens text[])
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_hashes text[];
begin
    if p_tokens is null or cardinality(p_tokens) = 0 then
        return '[]'::jsonb;
    end if;

    if cardinality(p_tokens) > 50 then
        raise exception 'TOO_MANY_TOKENS' using errcode = '22023';
    end if;

    select coalesce(array_agg(private.token_hash(t)), '{}')
      into v_hashes
      from unnest(p_tokens) t
     where t ~ '^[0-9a-f]{64}$';

    return (
        select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb)
          from (
              select o.id,
                     o.status,
                     o.subtotal,
                     o.admin_fee,
                     o.total,
                     o.outlets,
                     o.created_at,
                     o.updated_at,
                     (
                         select coalesce(
                                    jsonb_agg(
                                        jsonb_build_object(
                                            'brand', i.brand,
                                            'name', i.name,
                                            'qty', i.qty,
                                            'subtotal', i.subtotal,
                                            'options', i.options
                                        )
                                        order by i.id
                                    ),
                                    '[]'::jsonb
                                )
                           from public.order_items i
                          where i.order_id = o.id
                     ) as items
                from public.orders o
               where o.access_token_hash = any (v_hashes)
          ) x
    );
end;
$$;

-- Fungsi publik bisa dipanggil dengan publishable/anon key.
-- Fungsi admin tetap menolak tanpa token sesi yang valid.
revoke all on function public.admin_login(text, text) from public;
revoke all on function public.admin_logout(text) from public;
revoke all on function public.admin_me(text) from public;
revoke all on function public.admin_update_brand(text, text, boolean, integer) from public;
revoke all on function public.admin_update_store_settings(text, integer) from public;
revoke all on function public.admin_update_admin_whatsapp(text, text) from public;
revoke all on function public.admin_update_product(
    text, bigint, text, text, text, text, integer, integer, boolean, integer
) from public;
revoke all on function public.admin_create_product(
    text, text, text, text, text, text, integer, integer, boolean, integer
) from public;
revoke all on function public.admin_set_product_active(text, bigint, boolean) from public;
revoke all on function public.admin_save_product_options(text, bigint, jsonb) from public;
revoke all on function public.admin_dashboard(text, timestamptz) from public;
revoke all on function public.admin_list_orders(text, text, timestamptz, integer) from public;
revoke all on function public.admin_search_orders(
    text, timestamptz, text, text, text, integer, integer
) from public;
revoke all on function public.admin_set_order_status(text, bigint, text) from public;
revoke all on function public.create_order(text, text, jsonb, jsonb) from public;
revoke all on function public.get_customer_orders(text[]) from public;

grant execute on function public.admin_login(text, text) to anon, authenticated;
grant execute on function public.admin_logout(text) to anon, authenticated;
grant execute on function public.admin_me(text) to anon, authenticated;
grant execute on function public.admin_update_brand(text, text, boolean, integer) to anon, authenticated;
grant execute on function public.admin_update_store_settings(text, integer) to anon, authenticated;
grant execute on function public.admin_update_admin_whatsapp(text, text) to anon, authenticated;
grant execute on function public.admin_update_product(
    text, bigint, text, text, text, text, integer, integer, boolean, integer
) to anon, authenticated;
grant execute on function public.admin_create_product(
    text, text, text, text, text, text, integer, integer, boolean, integer
) to anon, authenticated;
grant execute on function public.admin_set_product_active(text, bigint, boolean) to anon, authenticated;
grant execute on function public.admin_save_product_options(text, bigint, jsonb) to anon, authenticated;
grant execute on function public.admin_dashboard(text, timestamptz) to anon, authenticated;
grant execute on function public.admin_list_orders(text, text, timestamptz, integer) to anon, authenticated;
grant execute on function public.admin_search_orders(
    text, timestamptz, text, text, text, integer, integer
) to anon, authenticated;
grant execute on function public.admin_set_order_status(text, bigint, text) to anon, authenticated;
grant execute on function public.create_order(text, text, jsonb, jsonb) to anon, authenticated;
grant execute on function public.get_customer_orders(text[]) to anon, authenticated;

commit;
