-- Supabase membuka skema public lewat Data API (kunci anon). RLS tanpa policy menutup
-- akses itu. Server memakai pemilik tabel, yang tidak terkena RLS.
ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE cashiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_meta ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE cart_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE deleted_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE _sqlx_migrations ENABLE ROW LEVEL SECURITY;
