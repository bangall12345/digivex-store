-- DIGIVEX: alihkan katalog ke top up koin saja.
-- Jalankan di Supabase > SQL Editor. Produk lama TIDAK dihapus, hanya disembunyikan (bisa dimunculkan lagi dari admin).
update public.products
   set status = 'hidden'
 where id not in ('higgs-domino', 'royal-dream');

-- Dua produk koin. Daftar koin & harga diisi dari dasbor admin (Produk > Edit), karena harga ditentukan oleh Anda.
insert into public.products (id, nama, icon, kategori, items, image_url, publisher, status, sort_order)
values
  ('higgs-domino', 'Higgs Domino', 'fa-coins', 'Game', '[]'::jsonb, 'assets/banner-domino.jpg', 'Top Up Koin', 'active', 1),
  ('royal-dream',  'Royal Dream',  'fa-coins', 'Game', '[]'::jsonb, 'assets/banner-royal.jpg',  'Top Up Koin', 'active', 2)
on conflict (id) do update
   set nama = excluded.nama, icon = excluded.icon, kategori = excluded.kategori,
       image_url = excluded.image_url, publisher = excluded.publisher,
       status = 'active', sort_order = excluded.sort_order;
