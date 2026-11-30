-- DIGIVEX STORE V8: data produk lengkap yang bisa diatur dari dasbor admin
-- Jalankan di Supabase SQL Editor (aman dijalankan berulang).

alter table public.products add column if not exists publisher   text;                    -- pembuat game, mis. Moonton
alter table public.products add column if not exists description text;                    -- teks "Tentang produk"
alter table public.products add column if not exists color       text;                    -- warna aksen, mis. #5c9dff
alter table public.products add column if not exists status      text not null default 'active';  -- active | soon | hidden
alter table public.products add column if not exists sort_order  integer not null default 0;

alter table public.products drop constraint if exists products_status_check;
alter table public.products add constraint products_status_check check (status in ('active','soon','hidden'));

-- Isi otomatis pembuat game untuk produk lama yang masih kosong
update public.products set publisher = 'Moonton'       where publisher is null and (lower(nama) like '%mobile legends%' or lower(id) like '%mobile-legends%');
update public.products set publisher = 'Tencent Games' where publisher is null and lower(nama) like '%pubg%';
update public.products set publisher = 'Garena'        where publisher is null and lower(nama) like '%free fire%';
update public.products set publisher = 'Riot Games'    where publisher is null and lower(nama) like '%valorant%';
update public.products set publisher = 'Vizta Games'   where publisher is null and lower(nama) like '%magic chess%';
