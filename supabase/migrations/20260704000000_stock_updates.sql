-- ============================================================
-- Stock management updates: unit-aware, cascade FK, indent number
-- ============================================================

-- 1) Fix the delete-item foreign key error by cascading transactions and
--    purchases when an item is deleted. Prior FK was ON DELETE RESTRICT
--    which caused: "update or delete on table \"items\" violates foreign
--    key constraint \"transactions_item_id_fkey\"".
ALTER TABLE public.transactions DROP CONSTRAINT IF EXISTS transactions_item_id_fkey;
ALTER TABLE public.transactions
  ADD CONSTRAINT transactions_item_id_fkey
  FOREIGN KEY (item_id) REFERENCES public.items(id) ON DELETE CASCADE;

ALTER TABLE public.purchases DROP CONSTRAINT IF EXISTS purchases_item_id_fkey;
ALTER TABLE public.purchases
  ADD CONSTRAINT purchases_item_id_fkey
  FOREIGN KEY (item_id) REFERENCES public.items(id) ON DELETE CASCADE;

-- 2) Add Indent Book Number column on transactions.
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS indent_number TEXT;
CREATE INDEX IF NOT EXISTS transactions_indent_idx ON public.transactions (indent_number);

-- 3) Standardize/loosen unit values (keep TEXT; front-end offers a select).
--    Add manual_date and bill_number on items so admin can record the
--    opening/first-stock entry inline from Add Item.
ALTER TABLE public.items
  ADD COLUMN IF NOT EXISTS manual_date DATE,
  ADD COLUMN IF NOT EXISTS bill_number TEXT;
