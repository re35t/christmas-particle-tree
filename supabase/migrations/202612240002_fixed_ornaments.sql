-- Keep shape and coordinates immutable once an ornament is placed.
revoke update(c,a,t) on public.ornaments from authenticated;
