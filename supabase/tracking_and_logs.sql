-- Run this SQL inside Supabase SQL Editor to enable persistent
-- 1) Rep Call & WhatsApp Audit Log
-- 2) Live Rep GPS Tracking History & Per-Rep Mandatory GPS Flag
-- 3) Web Push Notification Subscriptions
-- 4) Shipment Addition / Assignment / Edit Audit Log + Trigger on public.invoices

-- Ensure per-rep mandatory GPS column exists on users
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS tracking_enabled BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS public.rep_call_logs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  shipment_id TEXT,
  shipment_code TEXT,
  customer_name TEXT,
  phone TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'call',
  rep_name TEXT NOT NULL,
  rep_phone TEXT,
  sender_name TEXT,
  duration_sec INTEGER,
  outcome TEXT,
  status_flag TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rep_call_logs_created_at ON public.rep_call_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rep_call_logs_rep_name ON public.rep_call_logs (rep_name);
CREATE INDEX IF NOT EXISTS idx_rep_call_logs_sender_name ON public.rep_call_logs (sender_name);

ALTER TABLE public.rep_call_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "allow_all_rep_call_logs" ON public.rep_call_logs;
CREATE POLICY "allow_all_rep_call_logs" ON public.rep_call_logs
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
GRANT ALL ON public.rep_call_logs TO anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.rep_call_logs_id_seq TO anon, authenticated;

CREATE TABLE IF NOT EXISTS public.rep_locations (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  rep_name TEXT NOT NULL,
  rep_phone TEXT,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  accuracy DOUBLE PRECISION,
  speed DOUBLE PRECISION,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rep_locations_rep_time ON public.rep_locations (rep_name, recorded_at DESC);

ALTER TABLE public.rep_locations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "allow_all_rep_locations" ON public.rep_locations;
CREATE POLICY "allow_all_rep_locations" ON public.rep_locations
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
GRANT ALL ON public.rep_locations TO anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.rep_locations_id_seq TO anon, authenticated;

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id TEXT,
  username TEXT,
  role TEXT,
  endpoint TEXT UNIQUE NOT NULL,
  p256dh TEXT,
  auth TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "allow_all_push_subscriptions" ON public.push_subscriptions;
CREATE POLICY "allow_all_push_subscriptions" ON public.push_subscriptions
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
GRANT ALL ON public.push_subscriptions TO anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.push_subscriptions_id_seq TO anon, authenticated;

-- 4) Shipment Addition / Assignment / Modification Audit Log for Reps
CREATE TABLE IF NOT EXISTS public.shipment_audit_logs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  shipment_id TEXT NOT NULL,
  shipment_code TEXT,
  customer_name TEXT,
  rep_name TEXT,
  actor_name TEXT,
  action_type TEXT NOT NULL DEFAULT 'updated', -- 'added' | 'assigned' | 'updated'
  changes JSONB NOT NULL DEFAULT '[]'::jsonb,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  log_day DATE NOT NULL DEFAULT (NOW() AT TIME ZONE 'Africa/Cairo')::date,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ship_audit_rep_day ON public.shipment_audit_logs (rep_name, log_day DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ship_audit_created ON public.shipment_audit_logs (created_at DESC);

ALTER TABLE public.shipment_audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "allow_all_shipment_audit_logs" ON public.shipment_audit_logs;
CREATE POLICY "allow_all_shipment_audit_logs" ON public.shipment_audit_logs
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
GRANT ALL ON public.shipment_audit_logs TO anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.shipment_audit_logs_id_seq TO anon, authenticated;

-- Automatic Trigger on public.invoices to log every admin/dispatcher add, assign, or edit
CREATE OR REPLACE FUNCTION public.fn_log_invoice_audit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_changes JSONB := '[]'::jsonb;
  v_action TEXT := 'updated';
  v_details JSONB;
BEGIN
  v_details := jsonb_build_object(
    'phone', COALESCE(NEW."الهاتف", ''),
    'zone', COALESCE(NEW."الزون", ''),
    'address', COALESCE(NEW."العنوان", ''),
    'amount', COALESCE(NEW."المبلغ"::text, ''),
    'paid', COALESCE(NEW."المدفوع"::text, ''),
    'status', COALESCE(NEW."الحالة", ''),
    'daily', COALESCE(NEW."اليومية", ''),
    'sender', COALESCE(NEW."الراسل", ''),
    'notes', COALESCE(NEW."ملاحظات", '')
  );

  IF TG_OP = 'INSERT' THEN
    v_action := 'added';
    INSERT INTO public.shipment_audit_logs (
      shipment_id, shipment_code, customer_name, rep_name, actor_name, action_type, changes, details
    ) VALUES (
      NEW.id::text,
      COALESCE(NEW."كود الشحنة", ''),
      COALESCE(NEW."اسم العميل", ''),
      COALESCE(NEW."المندوب", ''),
      COALESCE(NULLIF(NEW."الموظف", ''), 'الإدارة'),
      v_action,
      jsonb_build_array(jsonb_build_object('field', 'إضافة شحنة', 'oldVal', '', 'newVal', COALESCE(NEW."الحالة", 'جديدة'))),
      v_details
    );
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF COALESCE(OLD."المندوب", '') IS DISTINCT FROM COALESCE(NEW."المندوب", '') THEN
      v_action := 'assigned';
      v_changes := v_changes || jsonb_build_object('field', 'المندوب (تسكين)', 'oldVal', COALESCE(OLD."المندوب", 'بدون'), 'newVal', COALESCE(NEW."المندوب", 'بدون'));
    END IF;
    IF COALESCE(OLD."الحالة", '') IS DISTINCT FROM COALESCE(NEW."الحالة", '') THEN
      v_changes := v_changes || jsonb_build_object('field', 'الحالة', 'oldVal', COALESCE(OLD."الحالة", ''), 'newVal', COALESCE(NEW."الحالة", ''));
    END IF;
    IF COALESCE(OLD."المبلغ"::text, '') IS DISTINCT FROM COALESCE(NEW."المبلغ"::text, '') THEN
      v_changes := v_changes || jsonb_build_object('field', 'المبلغ', 'oldVal', COALESCE(OLD."المبلغ"::text, ''), 'newVal', COALESCE(NEW."المبلغ"::text, ''));
    END IF;
    IF COALESCE(OLD."المدفوع"::text, '') IS DISTINCT FROM COALESCE(NEW."المدفوع"::text, '') THEN
      v_changes := v_changes || jsonb_build_object('field', 'المدفوع', 'oldVal', COALESCE(OLD."المدفوع"::text, ''), 'newVal', COALESCE(NEW."المدفوع"::text, ''));
    END IF;
    IF COALESCE(OLD."العنوان", '') IS DISTINCT FROM COALESCE(NEW."العنوان", '') THEN
      v_changes := v_changes || jsonb_build_object('field', 'العنوان', 'oldVal', COALESCE(OLD."العنوان", ''), 'newVal', COALESCE(NEW."العنوان", ''));
    END IF;
    IF COALESCE(OLD."الزون", '') IS DISTINCT FROM COALESCE(NEW."الزون", '') THEN
      v_changes := v_changes || jsonb_build_object('field', 'الزون', 'oldVal', COALESCE(OLD."الزون", ''), 'newVal', COALESCE(NEW."الزون", ''));
    END IF;
    IF COALESCE(OLD."الهاتف", '') IS DISTINCT FROM COALESCE(NEW."الهاتف", '') THEN
      v_changes := v_changes || jsonb_build_object('field', 'الهاتف', 'oldVal', COALESCE(OLD."الهاتف", ''), 'newVal', COALESCE(NEW."الهاتف", ''));
    END IF;
    IF COALESCE(OLD."ملاحظات", '') IS DISTINCT FROM COALESCE(NEW."ملاحظات", '') THEN
      v_changes := v_changes || jsonb_build_object('field', 'ملاحظات', 'oldVal', COALESCE(OLD."ملاحظات", ''), 'newVal', COALESCE(NEW."ملاحظات", ''));
    END IF;
    IF COALESCE(OLD."اليومية", '') IS DISTINCT FROM COALESCE(NEW."اليومية", '') THEN
      v_changes := v_changes || jsonb_build_object('field', 'اليومية', 'oldVal', COALESCE(OLD."اليومية", ''), 'newVal', COALESCE(NEW."اليومية", ''));
    END IF;

    IF jsonb_array_length(v_changes) > 0 THEN
      INSERT INTO public.shipment_audit_logs (
        shipment_id, shipment_code, customer_name, rep_name, actor_name, action_type, changes, details
      ) VALUES (
        NEW.id::text,
        COALESCE(NEW."كود الشحنة", ''),
        COALESCE(NEW."اسم العميل", ''),
        COALESCE(NEW."المندوب", ''),
        COALESCE(NULLIF(NEW."الموظف", ''), 'الإدارة'),
        v_action,
        v_changes,
        v_details
      );
    END IF;
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_log_invoice_audit ON public.invoices;
CREATE TRIGGER trg_log_invoice_audit
  AFTER INSERT OR UPDATE ON public.invoices
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_log_invoice_audit();
