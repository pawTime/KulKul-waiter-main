BEGIN;

-- Pastikan RVC KULKUL ada
INSERT INTO rvc (code, name)
VALUES ('KULKUL', 'Kulkul Restaurant')
ON CONFLICT (code) DO NOTHING;

DO $$
DECLARE
  kulkul_rvc_id uuid;
  rec RECORD;
BEGIN
  SELECT id INTO kulkul_rvc_id FROM rvc WHERE code='KULKUL';
  IF kulkul_rvc_id IS NULL THEN
    RAISE EXCEPTION 'RVC KULKUL not found';
  END IF;

  -- 1) Bersihkan SEMUA referensi FK ke menu_items.id milik KULKUL
  FOR rec IN
    SELECT
      tc.constraint_name,
      kcu.table_name    AS ref_table,
      kcu.column_name   AS ref_column
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name
    JOIN information_schema.constraint_column_usage ccu
      ON ccu.constraint_name = tc.constraint_name
    WHERE tc.constraint_type = 'FOREIGN KEY'
      AND ccu.table_name = 'menu_items'
      AND ccu.column_name = 'id'
  LOOP
    EXECUTE format(
      'DELETE FROM %I WHERE %I IN (SELECT id FROM menu_items WHERE rvc_id = $1)',
      rec.ref_table, rec.ref_column
    ) USING kulkul_rvc_id;
  END LOOP;

  -- 2) Hapus menu_items KULKUL
  DELETE FROM menu_items WHERE rvc_id = kulkul_rvc_id;

  -- 3) Insert ulang item (semua harga 100000)
  INSERT INTO menu_items (rvc_id, category, name, price, available) VALUES
  -- All Day Fav
  (kulkul_rvc_id,'All Day Fav','Caesar Salad Chicken',100000,TRUE),
  (kulkul_rvc_id,'All Day Fav','Caesar Salad Classic',100000,TRUE),
  (kulkul_rvc_id,'All Day Fav','Caesar Salad Prawn',  100000,TRUE),

  -- Sweets
  (kulkul_rvc_id,'Sweets','Assorted Gelato',100000,TRUE),
  (kulkul_rvc_id,'Sweets','Fried Banana',   100000,TRUE),
  (kulkul_rvc_id,'Sweets','Fruit Platter',  100000,TRUE),

  -- Burger & Sandwich
  (kulkul_rvc_id,'Burger & Sandwich','Caesar Wrap',   100000,TRUE),
  (kulkul_rvc_id,'Burger & Sandwich','Club Sandwich', 100000,TRUE),
  (kulkul_rvc_id,'Burger & Sandwich','Gourmet Hotdog',100000,TRUE),

  -- Drink → Kulkul Special
  (kulkul_rvc_id,'Kulkul Special','Choconut',        100000,TRUE),
  (kulkul_rvc_id,'Kulkul Special','Rapaska',         100000,TRUE),
  (kulkul_rvc_id,'Kulkul Special','Sweetest Moment', 100000,TRUE),

  -- Drink → Discovery Signature
  (kulkul_rvc_id,'Discovery Signature','Aperol Spritz',   100000,TRUE),
  (kulkul_rvc_id,'Discovery Signature','Bali Temptation', 100000,TRUE),
  (kulkul_rvc_id,'Discovery Signature','Banana Rama',     100000,TRUE),

  -- Drink → Classic Cocktails
  (kulkul_rvc_id,'Classic Cocktails','Caipiroska', 100000,TRUE),
  (kulkul_rvc_id,'Classic Cocktails','Mai Tai',    100000,TRUE),
  (kulkul_rvc_id,'Classic Cocktails','Long Island',100000,TRUE);
END $$;

COMMIT;

-- Verifikasi (harusnya hanya kategori di atas yang ada):
-- SELECT DISTINCT category FROM menu_items
-- WHERE rvc_id = (SELECT id FROM rvc WHERE code='KULKUL')
-- ORDER BY category;

-- SELECT category, name FROM menu_items
-- WHERE rvc_id = (SELECT id FROM rvc WHERE code='KULKUL')
-- ORDER BY category, name;
