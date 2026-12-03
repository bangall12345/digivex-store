-- Izinkan admin (role admin + MFA) menghapus pesanan dari dasbor admin.
drop policy if exists "digivex admin delete orders" on public.orders;
create policy "digivex admin delete orders" on public.orders
  for delete to authenticated
  using (public.digivex_is_admin());

-- Opsional: hapus SEMUA riwayat sekarang juga (pesanan uji coba mobile-legends). Hapus tanda -- di bawah untuk menjalankan.
-- delete from public.orders;
