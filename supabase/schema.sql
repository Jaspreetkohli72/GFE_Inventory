-- ============================================================================
-- GFE Inventory Manager — Supabase Schema & Atomic RPCs (inventory_* prefix)
-- Safe to run alongside existing public tables; never touches staff_roles or suppliers.
-- ============================================================================

-- 1. Categories
CREATE TABLE IF NOT EXISTS public.inventory_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Inventory Items (Parent Models for Tools; Bulk Stock for Consumables)
CREATE TABLE IF NOT EXISTS public.inventory_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  item_type text NOT NULL CHECK (item_type IN ('tool', 'consumable')),
  category_id uuid REFERENCES public.inventory_categories(id) ON DELETE SET NULL,
  unit text NOT NULL DEFAULT 'pcs',
  barcode text,
  qr_code text NOT NULL UNIQUE DEFAULT ('INV-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  qty_available integer NOT NULL DEFAULT 0 CHECK (qty_available >= 0),
  qty_needs_repair integer NOT NULL DEFAULT 0 CHECK (qty_needs_repair >= 0),
  qty_retired integer NOT NULL DEFAULT 0 CHECK (qty_retired >= 0),
  min_stock_threshold integer CHECK (min_stock_threshold IS NULL OR min_stock_threshold >= 0),
  needs_restock_manual boolean NOT NULL DEFAULT false,
  photo_url text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inventory_items_type ON public.inventory_items(item_type);
CREATE INDEX IF NOT EXISTS idx_inventory_items_category ON public.inventory_items(category_id);
CREATE INDEX IF NOT EXISTS idx_inventory_items_barcode ON public.inventory_items(barcode) WHERE barcode IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_inventory_items_qr ON public.inventory_items(qr_code);

-- 3. Sites
CREATE TABLE IF NOT EXISTS public.inventory_sites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  location text,
  site_date date NOT NULL DEFAULT ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  inactive_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (name, site_date)
);

CREATE INDEX IF NOT EXISTS idx_inventory_sites_status_date
  ON public.inventory_sites(status, site_date DESC, created_at DESC);

-- 4. Site Supervisors & Site Leaders
CREATE TABLE IF NOT EXISTS public.inventory_people (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  role_type text NOT NULL DEFAULT 'both' CHECK (role_type IN ('supervisor', 'leader', 'both')),
  phone text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inventory_people_name ON public.inventory_people(name);

-- 5. Site Assignments (Checkouts) — No expected_return_date; returned_at updated upon return
CREATE TABLE IF NOT EXISTS public.inventory_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id uuid NOT NULL REFERENCES public.inventory_items(id) ON DELETE CASCADE,
  site_id uuid NOT NULL REFERENCES public.inventory_sites(id) ON DELETE RESTRICT,
  supervisor_id uuid REFERENCES public.inventory_people(id) ON DELETE SET NULL,
  leader_id uuid REFERENCES public.inventory_people(id) ON DELETE SET NULL,
  qty_taken integer NOT NULL CHECK (qty_taken > 0),
  qty_returned_good integer NOT NULL DEFAULT 0 CHECK (qty_returned_good >= 0),
  qty_returned_repair integer NOT NULL DEFAULT 0 CHECK (qty_returned_repair >= 0),
  qty_consumed integer NOT NULL DEFAULT 0 CHECK (qty_consumed >= 0),
  taken_at timestamptz NOT NULL DEFAULT now(),
  returned_at timestamptz,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'partially_returned', 'returned', 'consumed')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inventory_assignments_item ON public.inventory_assignments(item_id);
CREATE INDEX IF NOT EXISTS idx_inventory_assignments_site ON public.inventory_assignments(site_id);
CREATE INDEX IF NOT EXISTS idx_inventory_assignments_status ON public.inventory_assignments(status);

-- 6. Individual Serialized Tool Units (each physical tool pc gets its own QR & status)
CREATE TABLE IF NOT EXISTS public.inventory_tool_units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id uuid NOT NULL REFERENCES public.inventory_items(id) ON DELETE CASCADE,
  unit_number integer NOT NULL CHECK (unit_number > 0),
  unit_label text NOT NULL,
  qr_code text NOT NULL UNIQUE DEFAULT ('INVU-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  barcode text,
  serial_number text,
  status text NOT NULL DEFAULT 'working_fine' CHECK (status IN ('working_fine', 'on_site', 'needs_repair', 'retired')),
  current_assignment_id uuid REFERENCES public.inventory_assignments(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (item_id, unit_number)
);

CREATE INDEX IF NOT EXISTS idx_inventory_tool_units_item ON public.inventory_tool_units(item_id);
CREATE INDEX IF NOT EXISTS idx_inventory_tool_units_status ON public.inventory_tool_units(status);
CREATE INDEX IF NOT EXISTS idx_inventory_tool_units_qr ON public.inventory_tool_units(qr_code);
CREATE INDEX IF NOT EXISTS idx_inventory_tool_units_barcode ON public.inventory_tool_units(barcode) WHERE barcode IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_inventory_tool_units_assignment ON public.inventory_tool_units(current_assignment_id) WHERE current_assignment_id IS NOT NULL;

-- 7. Assignment <-> Tool Unit mapping (tracks individual unit return date & condition)
CREATE TABLE IF NOT EXISTS public.inventory_assignment_units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id uuid NOT NULL REFERENCES public.inventory_assignments(id) ON DELETE CASCADE,
  unit_id uuid NOT NULL REFERENCES public.inventory_tool_units(id) ON DELETE CASCADE,
  returned_at timestamptz,
  return_condition text CHECK (return_condition IN ('working_fine', 'needs_repair')),
  notes text,
  photo_url text,
  UNIQUE (assignment_id, unit_id)
);

CREATE INDEX IF NOT EXISTS idx_inventory_assignment_units_assignment ON public.inventory_assignment_units(assignment_id);
CREATE INDEX IF NOT EXISTS idx_inventory_assignment_units_unit ON public.inventory_assignment_units(unit_id);

-- 8. Activity / Movement History Logs
CREATE TABLE IF NOT EXISTS public.inventory_activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id uuid NOT NULL REFERENCES public.inventory_items(id) ON DELETE CASCADE,
  unit_id uuid REFERENCES public.inventory_tool_units(id) ON DELETE SET NULL,
  assignment_id uuid REFERENCES public.inventory_assignments(id) ON DELETE SET NULL,
  action_type text NOT NULL CHECK (action_type IN (
    'created', 'checkout', 'return_good', 'return_repair',
    'consumed', 'repaired', 'restocked', 'retired', 'stock_audit', 'updated'
  )),
  qty integer,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  photo_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inventory_activity_logs_item ON public.inventory_activity_logs(item_id);
CREATE INDEX IF NOT EXISTS idx_inventory_activity_logs_created ON public.inventory_activity_logs(created_at DESC);

-- 9. Physical Stock Audits Summary
CREATE TABLE IF NOT EXISTS public.inventory_audits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  audited_at timestamptz NOT NULL DEFAULT now(),
  items_checked integer NOT NULL DEFAULT 0,
  discrepancies_found integer NOT NULL DEFAULT 0,
  notes text
);

-- 10. Web Push Subscriptions
CREATE TABLE IF NOT EXISTS public.inventory_push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- Triggers & Helper Functions
-- ============================================================================

CREATE OR REPLACE FUNCTION public.inventory_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'trg_inventory_items_updated'
  ) THEN
    CREATE TRIGGER trg_inventory_items_updated
      BEFORE UPDATE ON public.inventory_items
      FOR EACH ROW EXECUTE FUNCTION public.inventory_set_updated_at();
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'trg_inventory_tool_units_updated'
  ) THEN
    CREATE TRIGGER trg_inventory_tool_units_updated
      BEFORE UPDATE ON public.inventory_tool_units
      FOR EACH ROW EXECUTE FUNCTION public.inventory_set_updated_at();
  END IF;
END $$;

-- Recalculate tool summary counts from inventory_tool_units
CREATE OR REPLACE FUNCTION public.inventory_sync_tool_counts(p_item_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_type text;
  v_avail integer;
  v_repair integer;
  v_retired integer;
BEGIN
  SELECT item_type INTO v_type FROM public.inventory_items WHERE id = p_item_id;
  IF v_type IS DISTINCT FROM 'tool' THEN
    RETURN;
  END IF;

  SELECT
    COUNT(*) FILTER (WHERE status = 'working_fine'),
    COUNT(*) FILTER (WHERE status = 'needs_repair'),
    COUNT(*) FILTER (WHERE status = 'retired')
  INTO v_avail, v_repair, v_retired
  FROM public.inventory_tool_units
  WHERE item_id = p_item_id;

  UPDATE public.inventory_items
  SET
    qty_available = COALESCE(v_avail, 0),
    qty_needs_repair = COALESCE(v_repair, 0),
    qty_retired = COALESCE(v_retired, 0)
  WHERE id = p_item_id;
END;
$$;

-- ============================================================================
-- Atomic RPC Functions
-- ============================================================================

-- 1. Create item (auto-generates individual serialized units for tools)
CREATE OR REPLACE FUNCTION public.inventory_create_item_with_units(
  p_name text,
  p_item_type text,
  p_category_id uuid DEFAULT NULL,
  p_unit text DEFAULT 'pcs',
  p_barcode text DEFAULT NULL,
  p_initial_qty integer DEFAULT 0,
  p_min_stock_threshold integer DEFAULT NULL,
  p_photo_url text DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS public.inventory_items
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_item public.inventory_items;
  v_i integer;
BEGIN
  IF p_initial_qty < 0 THEN
    RAISE EXCEPTION 'Initial quantity cannot be negative';
  END IF;

  INSERT INTO public.inventory_items (
    name, item_type, category_id, unit, barcode,
    qty_available, min_stock_threshold, photo_url, notes
  )
  VALUES (
    trim(p_name),
    p_item_type,
    p_category_id,
    COALESCE(NULLIF(trim(p_unit), ''), 'pcs'),
    NULLIF(trim(p_barcode), ''),
    p_initial_qty,
    p_min_stock_threshold,
    NULLIF(trim(p_photo_url), ''),
    NULLIF(trim(p_notes), '')
  )
  RETURNING * INTO v_item;

  IF p_item_type = 'tool' AND p_initial_qty > 0 THEN
    FOR v_i IN 1..p_initial_qty LOOP
      INSERT INTO public.inventory_tool_units (
        item_id, unit_number, unit_label, status
      )
      VALUES (
        v_item.id,
        v_i,
        '#' || v_i,
        'working_fine'
      );
    END LOOP;
    PERFORM public.inventory_sync_tool_counts(v_item.id);
    SELECT * INTO v_item FROM public.inventory_items WHERE id = v_item.id;
  END IF;

  INSERT INTO public.inventory_activity_logs (item_id, action_type, qty, details, photo_url)
  VALUES (
    v_item.id,
    'created',
    p_initial_qty,
    jsonb_build_object('name', v_item.name, 'item_type', v_item.item_type, 'unit', v_item.unit),
    v_item.photo_url
  );

  RETURN v_item;
END;
$$;

-- 2. Add new tool units to an existing tool item
CREATE OR REPLACE FUNCTION public.inventory_add_tool_units(
  p_item_id uuid,
  p_qty integer,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_item public.inventory_items;
  v_max_num integer;
  v_i integer;
BEGIN
  IF p_qty <= 0 THEN
    RAISE EXCEPTION 'Quantity must be greater than zero';
  END IF;

  SELECT * INTO v_item FROM public.inventory_items WHERE id = p_item_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Item not found';
  END IF;
  IF v_item.item_type <> 'tool' THEN
    RAISE EXCEPTION 'Only tool items support individual units';
  END IF;

  SELECT COALESCE(MAX(unit_number), 0) INTO v_max_num
  FROM public.inventory_tool_units
  WHERE item_id = p_item_id;

  FOR v_i IN 1..p_qty LOOP
    INSERT INTO public.inventory_tool_units (item_id, unit_number, unit_label, status, notes)
    VALUES (p_item_id, v_max_num + v_i, '#' || (v_max_num + v_i), 'working_fine', NULLIF(trim(p_notes), ''));
  END LOOP;

  PERFORM public.inventory_sync_tool_counts(p_item_id);
  SELECT * INTO v_item FROM public.inventory_items WHERE id = p_item_id;

  INSERT INTO public.inventory_activity_logs (item_id, action_type, qty, details)
  VALUES (
    p_item_id,
    'restocked',
    p_qty,
    jsonb_build_object('notes', COALESCE(p_notes, 'Added new tool units'), 'new_available', v_item.qty_available)
  );

  RETURN jsonb_build_object('item_id', v_item.id, 'qty_available', v_item.qty_available);
END;
$$;

-- 3. Checkout / Assign item to site
CREATE OR REPLACE FUNCTION public.inventory_checkout_item(
  p_item_id uuid,
  p_site_id uuid,
  p_supervisor_id uuid DEFAULT NULL,
  p_leader_id uuid DEFAULT NULL,
  p_qty integer DEFAULT 1,
  p_unit_ids uuid[] DEFAULT NULL,
  p_taken_at timestamptz DEFAULT now(),
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_item public.inventory_items;
  v_site_name text;
  v_sup_name text;
  v_leader_name text;
  v_assignment public.inventory_assignments;
  v_selected_units uuid[];
  v_unit_id uuid;
  v_unit_labels text[];
  v_low_stock boolean := false;
BEGIN
  SELECT * INTO v_item FROM public.inventory_items WHERE id = p_item_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Item not found';
  END IF;

  SELECT name INTO v_site_name FROM public.inventory_sites WHERE id = p_site_id;
  IF v_site_name IS NULL THEN
    RAISE EXCEPTION 'Site not found';
  END IF;

  IF p_supervisor_id IS NOT NULL THEN
    SELECT name INTO v_sup_name FROM public.inventory_people WHERE id = p_supervisor_id;
  END IF;
  IF p_leader_id IS NOT NULL THEN
    SELECT name INTO v_leader_name FROM public.inventory_people WHERE id = p_leader_id;
  END IF;

  IF v_item.item_type = 'tool' THEN
    IF p_unit_ids IS NOT NULL AND array_length(p_unit_ids, 1) > 0 THEN
      SELECT array_agg(id ORDER BY unit_number), array_agg(unit_label ORDER BY unit_number)
      INTO v_selected_units, v_unit_labels
      FROM public.inventory_tool_units
      WHERE item_id = p_item_id
        AND id = ANY(p_unit_ids)
        AND status = 'working_fine';

      IF COALESCE(array_length(v_selected_units, 1), 0) <> array_length(p_unit_ids, 1) THEN
        RAISE EXCEPTION 'One or more selected tool units are not available (Working Fine)';
      END IF;
    ELSE
      IF p_qty <= 0 THEN
        RAISE EXCEPTION 'Quantity must be greater than zero';
      END IF;
      SELECT array_agg(id), array_agg(unit_label)
      INTO v_selected_units, v_unit_labels
      FROM (
        SELECT id, unit_label
        FROM public.inventory_tool_units
        WHERE item_id = p_item_id AND status = 'working_fine'
        ORDER BY unit_number ASC
        LIMIT p_qty
        FOR UPDATE
      ) sub;

      IF COALESCE(array_length(v_selected_units, 1), 0) < p_qty THEN
        RAISE EXCEPTION 'Not enough Working Fine units available (requested %, available %)', p_qty, COALESCE(array_length(v_selected_units, 1), 0);
      END IF;
    END IF;

    INSERT INTO public.inventory_assignments (
      item_id, site_id, supervisor_id, leader_id, qty_taken, taken_at, status, notes
    )
    VALUES (
      p_item_id, p_site_id, p_supervisor_id, p_leader_id,
      array_length(v_selected_units, 1), COALESCE(p_taken_at, now()), 'active', NULLIF(trim(p_notes), '')
    )
    RETURNING * INTO v_assignment;

    FOREACH v_unit_id IN ARRAY v_selected_units LOOP
      INSERT INTO public.inventory_assignment_units (assignment_id, unit_id)
      VALUES (v_assignment.id, v_unit_id);

      UPDATE public.inventory_tool_units
      SET status = 'on_site', current_assignment_id = v_assignment.id
      WHERE id = v_unit_id;
    END LOOP;

    PERFORM public.inventory_sync_tool_counts(p_item_id);
    SELECT * INTO v_item FROM public.inventory_items WHERE id = p_item_id;

  ELSE
    IF p_qty <= 0 THEN
      RAISE EXCEPTION 'Quantity must be greater than zero';
    END IF;
    IF v_item.qty_available < p_qty THEN
      RAISE EXCEPTION 'Insufficient stock: requested %, available %', p_qty, v_item.qty_available;
    END IF;

    UPDATE public.inventory_items
    SET qty_available = qty_available - p_qty
    WHERE id = p_item_id
    RETURNING * INTO v_item;

    INSERT INTO public.inventory_assignments (
      item_id, site_id, supervisor_id, leader_id, qty_taken, taken_at, status, notes
    )
    VALUES (
      p_item_id, p_site_id, p_supervisor_id, p_leader_id,
      p_qty, COALESCE(p_taken_at, now()), 'active', NULLIF(trim(p_notes), '')
    )
    RETURNING * INTO v_assignment;
  END IF;

  IF v_item.min_stock_threshold IS NOT NULL AND v_item.qty_available < v_item.min_stock_threshold THEN
    v_low_stock := true;
  END IF;

  INSERT INTO public.inventory_activity_logs (item_id, assignment_id, action_type, qty, details)
  VALUES (
    p_item_id,
    v_assignment.id,
    'checkout',
    v_assignment.qty_taken,
    jsonb_build_object(
      'site', v_site_name,
      'supervisor', v_sup_name,
      'leader', v_leader_name,
      'units', v_unit_labels,
      'notes', p_notes
    )
  );

  RETURN jsonb_build_object(
    'assignment_id', v_assignment.id,
    'item_id', v_item.id,
    'item_name', v_item.name,
    'item_type', v_item.item_type,
    'unit', v_item.unit,
    'qty_taken', v_assignment.qty_taken,
    'qty_available', v_item.qty_available,
    'min_stock_threshold', v_item.min_stock_threshold,
    'low_stock_triggered', v_low_stock
  );
END;
$$;

-- 3b. Assign Consumable to Workshop (immediately marks consumed; no return)
CREATE OR REPLACE FUNCTION public.inventory_consume_in_workshop(
  p_item_id uuid,
  p_qty integer DEFAULT 1,
  p_taken_at timestamptz DEFAULT now(),
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_item public.inventory_items;
  v_low_stock boolean := false;
BEGIN
  IF p_qty IS NULL OR p_qty <= 0 THEN
    RAISE EXCEPTION 'Quantity must be greater than zero';
  END IF;

  SELECT * INTO v_item FROM public.inventory_items WHERE id = p_item_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Item not found';
  END IF;

  IF v_item.item_type <> 'consumable' THEN
    RAISE EXCEPTION 'Only consumables can be assigned to Workshop';
  END IF;

  IF v_item.qty_available < p_qty THEN
    RAISE EXCEPTION 'Insufficient stock: requested %, available %', p_qty, v_item.qty_available;
  END IF;

  UPDATE public.inventory_items
  SET qty_available = qty_available - p_qty
  WHERE id = p_item_id
  RETURNING * INTO v_item;

  IF v_item.min_stock_threshold IS NOT NULL AND v_item.qty_available < v_item.min_stock_threshold THEN
    v_low_stock := true;
  END IF;

  INSERT INTO public.inventory_activity_logs (item_id, action_type, qty, details)
  VALUES (
    p_item_id,
    'consumed',
    p_qty,
    jsonb_build_object(
      'site', 'Workshop',
      'workshop', true,
      'taken_at', COALESCE(p_taken_at, now()),
      'notes', NULLIF(trim(p_notes), '')
    )
  );

  RETURN jsonb_build_object(
    'item_id', v_item.id,
    'item_name', v_item.name,
    'unit', v_item.unit,
    'qty_consumed', p_qty,
    'qty_available', v_item.qty_available,
    'min_stock_threshold', v_item.min_stock_threshold,
    'low_stock_triggered', v_low_stock
  );
END;
$$;

-- 4. Process Return / Condition Check-In (updates returned_at upon return)
CREATE OR REPLACE FUNCTION public.inventory_process_return(
  p_assignment_id uuid,
  p_returned_at timestamptz DEFAULT now(),
  p_unit_returns jsonb DEFAULT '[]'::jsonb,
  p_qty_good integer DEFAULT 0,
  p_qty_repair integer DEFAULT 0,
  p_qty_consumed integer DEFAULT 0,
  p_photo_url text DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_assign public.inventory_assignments;
  v_item public.inventory_items;
  v_site_name text;
  v_elem jsonb;
  v_uid uuid;
  v_cond text;
  v_unotes text;
  v_good_cnt integer := 0;
  v_repair_cnt integer := 0;
  v_remaining integer;
  v_total_accounted integer;
  v_new_status text;
  v_ret_ts timestamptz := COALESCE(p_returned_at, now());
BEGIN
  SELECT * INTO v_assign FROM public.inventory_assignments WHERE id = p_assignment_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Assignment not found';
  END IF;

  SELECT * INTO v_item FROM public.inventory_items WHERE id = v_assign.item_id FOR UPDATE;
  SELECT name INTO v_site_name FROM public.inventory_sites WHERE id = v_assign.site_id;

  IF v_item.item_type = 'tool' THEN
    IF jsonb_array_length(COALESCE(p_unit_returns, '[]'::jsonb)) = 0 THEN
      RAISE EXCEPTION 'Please select at least one tool unit to return';
    END IF;

    FOR v_elem IN SELECT * FROM jsonb_array_elements(p_unit_returns) LOOP
      v_uid := (v_elem->>'unit_id')::uuid;
      v_cond := v_elem->>'condition';
      v_unotes := NULLIF(trim(COALESCE(v_elem->>'notes', p_notes, '')), '');

      IF v_cond NOT IN ('working_fine', 'needs_repair') THEN
        RAISE EXCEPTION 'Invalid return condition: %', v_cond;
      END IF;

      UPDATE public.inventory_assignment_units
      SET returned_at = v_ret_ts, return_condition = v_cond, notes = v_unotes, photo_url = NULLIF(trim(p_photo_url), '')
      WHERE assignment_id = p_assignment_id AND unit_id = v_uid AND returned_at IS NULL;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Unit % is not active on this assignment', v_uid;
      END IF;

      UPDATE public.inventory_tool_units
      SET
        status = v_cond,
        current_assignment_id = NULL,
        notes = COALESCE(v_unotes, notes)
      WHERE id = v_uid;

      IF v_cond = 'working_fine' THEN
        v_good_cnt := v_good_cnt + 1;
      ELSE
        v_repair_cnt := v_repair_cnt + 1;
      END IF;

      INSERT INTO public.inventory_activity_logs (item_id, unit_id, assignment_id, action_type, qty, details, photo_url)
      VALUES (
        v_item.id,
        v_uid,
        p_assignment_id,
        CASE WHEN v_cond = 'working_fine' THEN 'return_good' ELSE 'return_repair' END,
        1,
        jsonb_build_object('site', v_site_name, 'returned_at', v_ret_ts, 'notes', v_unotes),
        NULLIF(trim(p_photo_url), '')
      );
    END LOOP;

    v_total_accounted := v_assign.qty_returned_good + v_assign.qty_returned_repair + v_assign.qty_consumed + v_good_cnt + v_repair_cnt;
    v_new_status := CASE WHEN v_total_accounted >= v_assign.qty_taken THEN 'returned' ELSE 'partially_returned' END;

    UPDATE public.inventory_assignments
    SET
      qty_returned_good = qty_returned_good + v_good_cnt,
      qty_returned_repair = qty_returned_repair + v_repair_cnt,
      returned_at = v_ret_ts,
      status = v_new_status
    WHERE id = p_assignment_id;

    PERFORM public.inventory_sync_tool_counts(v_item.id);
    SELECT * INTO v_item FROM public.inventory_items WHERE id = v_item.id;

    RETURN jsonb_build_object(
      'assignment_id', p_assignment_id,
      'item_id', v_item.id,
      'item_name', v_item.name,
      'status', v_new_status,
      'returned_good', v_good_cnt,
      'returned_repair', v_repair_cnt,
      'repair_triggered', v_repair_cnt > 0
    );
  ELSE
    v_remaining := v_assign.qty_taken - v_assign.qty_returned_good - v_assign.qty_returned_repair - v_assign.qty_consumed;
    IF (p_qty_good + p_qty_repair + p_qty_consumed) <= 0 THEN
      RAISE EXCEPTION 'Enter a positive quantity to return or mark as used';
    END IF;
    IF (p_qty_good + p_qty_repair + p_qty_consumed) > v_remaining THEN
      RAISE EXCEPTION 'Total exceeds remaining quantity on site (%)', v_remaining;
    END IF;

    UPDATE public.inventory_items
    SET
      qty_available = qty_available + p_qty_good,
      qty_needs_repair = qty_needs_repair + p_qty_repair
    WHERE id = v_item.id
    RETURNING * INTO v_item;

    v_total_accounted := v_assign.qty_returned_good + v_assign.qty_returned_repair + v_assign.qty_consumed + p_qty_good + p_qty_repair + p_qty_consumed;
    IF v_total_accounted >= v_assign.qty_taken THEN
      v_new_status := CASE WHEN (v_assign.qty_consumed + p_qty_consumed) = v_assign.qty_taken THEN 'consumed' ELSE 'returned' END;
    ELSE
      v_new_status := 'partially_returned';
    END IF;

    UPDATE public.inventory_assignments
    SET
      qty_returned_good = qty_returned_good + p_qty_good,
      qty_returned_repair = qty_returned_repair + p_qty_repair,
      qty_consumed = qty_consumed + p_qty_consumed,
      returned_at = CASE WHEN (p_qty_good + p_qty_repair) > 0 THEN v_ret_ts ELSE returned_at END,
      status = v_new_status
    WHERE id = p_assignment_id;

    IF p_qty_good > 0 THEN
      INSERT INTO public.inventory_activity_logs (item_id, assignment_id, action_type, qty, details)
      VALUES (v_item.id, p_assignment_id, 'return_good', p_qty_good, jsonb_build_object('site', v_site_name, 'returned_at', v_ret_ts, 'notes', p_notes));
    END IF;
    IF p_qty_consumed > 0 THEN
      INSERT INTO public.inventory_activity_logs (item_id, assignment_id, action_type, qty, details)
      VALUES (v_item.id, p_assignment_id, 'consumed', p_qty_consumed, jsonb_build_object('site', v_site_name, 'notes', p_notes));
    END IF;

    RETURN jsonb_build_object(
      'assignment_id', p_assignment_id,
      'item_id', v_item.id,
      'item_name', v_item.name,
      'status', v_new_status,
      'returned_good', p_qty_good,
      'consumed', p_qty_consumed,
      'repair_triggered', false
    );
  END IF;
END;
$$;

-- 5. Update individual tool unit status (Working Fine <-> Needs Repair -> Retired)
CREATE OR REPLACE FUNCTION public.inventory_update_unit_status(
  p_unit_id uuid,
  p_new_status text,
  p_notes text DEFAULT NULL,
  p_photo_url text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_unit public.inventory_tool_units;
  v_item public.inventory_items;
  v_action text;
BEGIN
  IF p_new_status NOT IN ('working_fine', 'needs_repair', 'retired') THEN
    RAISE EXCEPTION 'Invalid warehouse unit status: %', p_new_status;
  END IF;

  SELECT * INTO v_unit FROM public.inventory_tool_units WHERE id = p_unit_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tool unit not found';
  END IF;
  IF v_unit.status = 'on_site' THEN
    RAISE EXCEPTION 'Return this unit from site before changing warehouse status';
  END IF;

  UPDATE public.inventory_tool_units
  SET
    status = p_new_status,
    notes = COALESCE(NULLIF(trim(p_notes), ''), notes)
  WHERE id = p_unit_id;

  PERFORM public.inventory_sync_tool_counts(v_unit.item_id);
  SELECT * INTO v_item FROM public.inventory_items WHERE id = v_unit.item_id;

  v_action := CASE
    WHEN v_unit.status = 'needs_repair' AND p_new_status = 'working_fine' THEN 'repaired'
    WHEN p_new_status = 'retired' THEN 'retired'
    WHEN p_new_status = 'needs_repair' THEN 'return_repair'
    ELSE 'updated'
  END;

  INSERT INTO public.inventory_activity_logs (item_id, unit_id, action_type, qty, details, photo_url)
  VALUES (
    v_unit.item_id,
    p_unit_id,
    v_action,
    1,
    jsonb_build_object('unit_label', v_unit.unit_label, 'from_status', v_unit.status, 'to_status', p_new_status, 'notes', p_notes),
    NULLIF(trim(p_photo_url), '')
  );

  RETURN jsonb_build_object(
    'unit_id', p_unit_id,
    'unit_label', v_unit.unit_label,
    'item_id', v_item.id,
    'item_name', v_item.name,
    'new_status', p_new_status,
    'repair_triggered', (p_new_status = 'needs_repair' AND v_unit.status <> 'needs_repair')
  );
END;
$$;

-- 6. Restock Consumable (or add new Tool units)
CREATE OR REPLACE FUNCTION public.inventory_restock_item(
  p_item_id uuid,
  p_qty integer,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_item public.inventory_items;
BEGIN
  IF p_qty <= 0 THEN
    RAISE EXCEPTION 'Restock quantity must be greater than zero';
  END IF;

  SELECT * INTO v_item FROM public.inventory_items WHERE id = p_item_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Item not found';
  END IF;

  IF v_item.item_type = 'tool' THEN
    RETURN public.inventory_add_tool_units(p_item_id, p_qty, p_notes);
  END IF;

  UPDATE public.inventory_items
  SET
    qty_available = qty_available + p_qty,
    needs_restock_manual = CASE
      WHEN min_stock_threshold IS NULL OR (qty_available + p_qty) >= min_stock_threshold THEN false
      ELSE needs_restock_manual
    END
  WHERE id = p_item_id
  RETURNING * INTO v_item;

  INSERT INTO public.inventory_activity_logs (item_id, action_type, qty, details)
  VALUES (
    p_item_id,
    'restocked',
    p_qty,
    jsonb_build_object('notes', p_notes, 'new_available', v_item.qty_available)
  );

  RETURN jsonb_build_object('item_id', v_item.id, 'qty_available', v_item.qty_available);
END;
$$;

-- 7. Physical Stock Reconciliation / Audit Match
CREATE OR REPLACE FUNCTION public.inventory_reconcile_stock(
  p_audit_notes text DEFAULT NULL,
  p_consumable_counts jsonb DEFAULT '[]'::jsonb,
  p_unit_updates jsonb DEFAULT '[]'::jsonb,
  p_items_checked integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_audit public.inventory_audits;
  v_elem jsonb;
  v_item public.inventory_items;
  v_unit public.inventory_tool_units;
  v_counted integer;
  v_diff integer;
  v_new_status text;
  v_discrepancies integer := 0;
  v_low_stock jsonb := '[]'::jsonb;
  v_repairs jsonb := '[]'::jsonb;
  v_affected_items uuid[] := '{}'::uuid[];
  v_item_id uuid;
BEGIN
  -- Process consumable physical count adjustments
  FOR v_elem IN SELECT * FROM jsonb_array_elements(COALESCE(p_consumable_counts, '[]'::jsonb)) LOOP
    v_item_id := (v_elem->>'item_id')::uuid;
    v_counted := (v_elem->>'counted_available')::integer;
    IF v_counted < 0 THEN
      RAISE EXCEPTION 'Counted stock cannot be negative';
    END IF;

    SELECT * INTO v_item FROM public.inventory_items WHERE id = v_item_id FOR UPDATE;
    IF FOUND AND v_item.item_type = 'consumable' THEN
      v_diff := v_counted - v_item.qty_available;
      IF v_diff <> 0 THEN
        v_discrepancies := v_discrepancies + 1;
        UPDATE public.inventory_items SET qty_available = v_counted WHERE id = v_item.id RETURNING * INTO v_item;
      END IF;

      INSERT INTO public.inventory_activity_logs (item_id, action_type, qty, details)
      VALUES (
        v_item.id,
        'stock_audit',
        v_diff,
        jsonb_build_object(
          'previous_qty', v_counted - v_diff,
          'counted_qty', v_counted,
          'variance', v_diff,
          'notes', COALESCE(NULLIF(trim(v_elem->>'notes'), ''), p_audit_notes)
        )
      );

      IF v_item.min_stock_threshold IS NOT NULL AND v_item.qty_available < v_item.min_stock_threshold THEN
        v_low_stock := v_low_stock || jsonb_build_object(
          'id', v_item.id, 'name', v_item.name,
          'qty_available', v_item.qty_available, 'min_stock_threshold', v_item.min_stock_threshold,
          'unit', v_item.unit
        );
      END IF;
    END IF;
  END LOOP;

  -- Process individual tool unit warehouse verification/status updates
  FOR v_elem IN SELECT * FROM jsonb_array_elements(COALESCE(p_unit_updates, '[]'::jsonb)) LOOP
    SELECT * INTO v_unit FROM public.inventory_tool_units WHERE id = (v_elem->>'unit_id')::uuid FOR UPDATE;
    IF FOUND AND v_unit.status <> 'on_site' THEN
      v_new_status := v_elem->>'new_status';
      IF v_new_status IN ('working_fine', 'needs_repair', 'retired') AND v_new_status <> v_unit.status THEN
        v_discrepancies := v_discrepancies + 1;
        UPDATE public.inventory_tool_units
        SET status = v_new_status, notes = COALESCE(NULLIF(trim(v_elem->>'notes'), ''), notes)
        WHERE id = v_unit.id;

        v_affected_items := array_append(v_affected_items, v_unit.item_id);

        INSERT INTO public.inventory_activity_logs (item_id, unit_id, action_type, qty, details)
        VALUES (
          v_unit.item_id,
          v_unit.id,
          'stock_audit',
          1,
          jsonb_build_object(
            'unit_label', v_unit.unit_label,
            'previous_status', v_unit.status,
            'counted_status', v_new_status,
            'notes', COALESCE(NULLIF(trim(v_elem->>'notes'), ''), p_audit_notes)
          )
        );

        IF v_new_status = 'needs_repair' THEN
          SELECT * INTO v_item FROM public.inventory_items WHERE id = v_unit.item_id;
          v_repairs := v_repairs || jsonb_build_object('item_id', v_unit.item_id, 'item_name', v_item.name, 'unit_label', v_unit.unit_label);
        END IF;
      END IF;
    END IF;
  END LOOP;

  -- Sync counts for affected tools
  IF array_length(v_affected_items, 1) > 0 THEN
    FOR v_item_id IN SELECT DISTINCT unnest(v_affected_items) LOOP
      PERFORM public.inventory_sync_tool_counts(v_item_id);
    END LOOP;
  END IF;

  INSERT INTO public.inventory_audits (items_checked, discrepancies_found, notes)
  VALUES (GREATEST(p_items_checked, 0), v_discrepancies, NULLIF(trim(p_audit_notes), ''))
  RETURNING * INTO v_audit;

  RETURN jsonb_build_object(
    'audit_id', v_audit.id,
    'audited_at', v_audit.audited_at,
    'items_checked', v_audit.items_checked,
    'discrepancies_found', v_discrepancies,
    'low_stock_items', v_low_stock,
    'repair_items', v_repairs
  );
END;
$$;

-- ============================================================================
-- RLS & Open Access Policies (App has no auth; exposed via anon/authenticated)
-- ============================================================================

ALTER TABLE public.inventory_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_sites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_people ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_tool_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_assignment_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_audits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_push_subscriptions ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON TABLE
  public.inventory_categories,
  public.inventory_items,
  public.inventory_sites,
  public.inventory_people,
  public.inventory_assignments,
  public.inventory_tool_units,
  public.inventory_assignment_units,
  public.inventory_activity_logs,
  public.inventory_audits,
  public.inventory_push_subscriptions
TO anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.inventory_set_updated_at(),
  public.inventory_sync_tool_counts(uuid),
  public.inventory_create_item_with_units(text, text, uuid, text, text, integer, integer, text, text),
  public.inventory_add_tool_units(uuid, integer, text),
  public.inventory_checkout_item(uuid, uuid, uuid, uuid, integer, uuid[], timestamptz, text),
  public.inventory_process_return(uuid, timestamptz, jsonb, integer, integer, integer, text, text),
  public.inventory_update_unit_status(uuid, text, text, text),
  public.inventory_restock_item(uuid, integer, text),
  public.inventory_reconcile_stock(text, jsonb, jsonb, integer)
TO anon, authenticated;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'inventory_categories',
    'inventory_items',
    'inventory_sites',
    'inventory_people',
    'inventory_assignments',
    'inventory_tool_units',
    'inventory_assignment_units',
    'inventory_activity_logs',
    'inventory_audits',
    'inventory_push_subscriptions'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = t AND policyname = 'allow_open_all'
    ) THEN
      EXECUTE format('CREATE POLICY "allow_open_all" ON public.%I FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);', t);
    END IF;
  END LOOP;
END $$;

-- ============================================================================
-- Seed Default Categories
-- ============================================================================
INSERT INTO public.inventory_categories (name) VALUES
  ('Power Tools'),
  ('Hand Tools'),
  ('Safety Gear'),
  ('Electrical & Cables'),
  ('Fasteners & Consumables'),
  ('Measuring & Testing'),
  ('Plumbing & Hardware')
ON CONFLICT (name) DO NOTHING;

-- ============================================================================
-- Storage Bucket for Item & Damage Photos
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('inventory-photos', 'inventory-photos', true)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'inventory_photos_select'
  ) THEN
    CREATE POLICY "inventory_photos_select"
      ON storage.objects FOR SELECT TO anon, authenticated
      USING (bucket_id = 'inventory-photos');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'inventory_photos_insert'
  ) THEN
    CREATE POLICY "inventory_photos_insert"
      ON storage.objects FOR INSERT TO anon, authenticated
      WITH CHECK (bucket_id = 'inventory-photos');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'inventory_photos_update'
  ) THEN
    CREATE POLICY "inventory_photos_update"
      ON storage.objects FOR UPDATE TO anon, authenticated
      USING (bucket_id = 'inventory-photos')
      WITH CHECK (bucket_id = 'inventory-photos');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'inventory_photos_delete'
  ) THEN
    CREATE POLICY "inventory_photos_delete"
      ON storage.objects FOR DELETE TO anon, authenticated
      USING (bucket_id = 'inventory-photos');
  END IF;
END $$;
