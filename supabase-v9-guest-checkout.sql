-- DIGIVEX STORE V9: checkout tamu (pembeli TIDAK wajib login).
-- Jalankan di Supabase SQL Editor setelah supabase-migration.sql, v6 dan v8. Aman dijalankan berulang.

alter table public.orders alter column user_id drop not null;
alter table public.orders add column if not exists cost_price    numeric(14,2);
alter table public.orders add column if not exists invoice_url   text;
alter table public.orders add column if not exists contact_wa    text;
alter table public.orders add column if not exists contact_email text;
alter table public.orders add column if not exists access_token  text;
alter table public.products add column if not exists status text not null default 'active';
create index if not exists orders_contact_wa_idx on public.orders(contact_wa);

-- Buat pesanan: boleh dipanggil tanpa login. Harga & modal selalu dari database, bukan dari browser.
create or replace function public.create_guest_order(
  p_product_id text, p_item_name text, p_target_id text, p_payment_method text,
  p_whatsapp text, p_email text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_product public.products; v_item jsonb; v_order public.orders; v_price numeric; v_cost numeric;
  v_wa text; v_email text; v_token text; v_name text; v_label text;
begin
  if p_payment_method not in ('QRIS','DANA','OVO') then raise exception 'Metode pembayaran tidak valid'; end if;
  if p_target_id !~ '^[0-9]{4,20}( \([0-9]{1,8}\))?$' then raise exception 'ID tujuan tidak valid'; end if;
  v_wa := regexp_replace(coalesce(p_whatsapp,''), '[^0-9+]', '', 'g');
  if v_wa !~ '^\+?[0-9]{9,15}$' then raise exception 'Nomor WhatsApp tidak valid'; end if;
  v_email := nullif(trim(coalesce(p_email,'')), '');
  if v_email is not null and (length(v_email) > 120 or v_email !~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') then
    raise exception 'Email tidak valid';
  end if;
  if (select count(*) from public.orders where contact_wa = v_wa and status = 'Pending') >= 5 then
    raise exception 'Terlalu banyak pesanan menunggu pembayaran';
  end if;

  select * into v_product from public.products where id = p_product_id;
  if not found then raise exception 'Produk tidak ditemukan'; end if;
  if coalesce(v_product.status,'active') <> 'active' then raise exception 'Produk belum tersedia'; end if;
  select i into v_item from jsonb_array_elements(v_product.items) i where i->>'nama' = p_item_name limit 1;
  if v_item is null then raise exception 'Item tidak ditemukan'; end if;
  v_price := coalesce((v_item->>'harga')::numeric, 0);
  if v_price <= 0 then raise exception 'Harga item tidak valid'; end if;
  if nullif(v_item->>'modal','') is not null then
    v_cost := (v_item->>'modal')::numeric;
    if v_cost < 0 or v_cost > v_price then raise exception 'Harga modal tidak valid'; end if;
  end if;

  if auth.uid() is not null then
    select full_name into v_name from public.profiles where id = auth.uid();
    v_label := coalesce(v_name,'Pengguna') || ' (' || coalesce(auth.jwt()->>'email', v_wa) || ')';
  else
    v_label := 'Tamu · ' || v_wa || coalesce(' · ' || v_email, '');
  end if;

  v_token := replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','');
  insert into public.orders(user_id, user_name, product_name, item_name, price, cost_price, target_id,
                            payment_method, status, contact_wa, contact_email, access_token)
  values (auth.uid(), v_label, v_product.nama, p_item_name, v_price, v_cost, p_target_id,
          p_payment_method, 'Pending', v_wa, v_email, v_token)
  returning * into v_order;

  return jsonb_build_object('id', v_order.id, 'token', v_token, 'status', v_order.status, 'price', v_order.price,
    'product_name', v_order.product_name, 'item_name', v_order.item_name, 'target_id', v_order.target_id,
    'payment_method', v_order.payment_method, 'created_at', v_order.created_at);
end $$;
revoke all on function public.create_guest_order(text,text,text,text,text,text) from public;
grant execute on function public.create_guest_order(text,text,text,text,text,text) to anon, authenticated;

-- Lihat satu pesanan: wajib punya id + token rahasia dari saat pesanan dibuat (tidak bisa ditebak).
create or replace function public.get_guest_order(p_order_id text, p_token text)
returns jsonb language sql security definer set search_path = public stable as $$
  select jsonb_build_object('id', o.id, 'status', o.status, 'price', o.price, 'product_name', o.product_name,
    'item_name', o.item_name, 'target_id', o.target_id, 'payment_method', o.payment_method,
    'created_at', o.created_at, 'invoice_url', o.invoice_url)
  from public.orders o
  where o.id::text = p_order_id and o.access_token is not null and o.access_token = p_token
  limit 1;
$$;
revoke all on function public.get_guest_order(text,text) from public;
grant execute on function public.get_guest_order(text,text) to anon, authenticated;
