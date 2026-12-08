-- ================================================================
-- FULL DATABASE SETUP + SYNC WITH SUPABASE AUTH (auth.users)
-- Run this entire file ONCE in Supabase Dashboard -> SQL Editor
-- ================================================================

-- 1) Public Users profile table (synced with Authentication -> Users)
CREATE TABLE IF NOT EXISTS public.users (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  auth_id UUID UNIQUE,
  username TEXT NOT NULL,
  phone TEXT DEFAULT '',
  email TEXT UNIQUE,
  password TEXT DEFAULT '',
  role TEXT NOT NULL DEFAULT 'rep',
  approved BOOLEAN NOT NULL DEFAULT false,
  tracking_enabled BOOLEAN NOT NULL DEFAULT true,
  parent_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS auth_id UUID UNIQUE;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS tracking_enabled BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS parent_id TEXT;
ALTER TABLE public.users ALTER COLUMN password DROP NOT NULL;
ALTER TABLE public.users ALTER COLUMN phone DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_users_phone ON public.users (phone);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone_unique ON public.users (phone) WHERE phone IS NOT NULL AND phone <> '';
CREATE INDEX IF NOT EXISTS idx_users_role ON public.users (role);

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "allow_all_users" ON public.users;
CREATE POLICY "allow_all_users" ON public.users
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
GRANT ALL ON public.users TO anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.users_id_seq TO anon, authenticated;

-- 2) Backfill existing accounts already in Authentication -> Users (auth.users)
INSERT INTO public.users (auth_id, username, phone, email, password, role, approved, tracking_enabled, created_at)
SELECT
  au.id,
  COALESCE(
    NULLIF(au.raw_user_meta_data->>'username', ''),
    NULLIF(au.raw_user_meta_data->>'full_name', ''),
    NULLIF(au.raw_user_meta_data->>'name', ''),
    NULLIF(SPLIT_PART(COALESCE(au.email, ''), '@', 1), ''),
    'مستخدم'
  ),
  COALESCE(NULLIF(au.phone, ''), NULLIF(au.raw_user_meta_data->>'phone', ''), ''),
  au.email,
  '',
  COALESCE(
    NULLIF(au.raw_user_meta_data->>'role', ''),
    NULLIF(au.raw_app_meta_data->>'role', ''),
    CASE
      WHEN ROW_NUMBER() OVER (ORDER BY au.created_at ASC) = 1 THEN 'admin'
      ELSE 'rep'
    END
  ),
  COALESCE((au.raw_user_meta_data->>'approved')::boolean, true),
  COALESCE((au.raw_user_meta_data->>'tracking_enabled')::boolean, true),
  COALESCE(au.created_at, NOW())
FROM auth.users au
WHERE au.email IS NOT NULL
ON CONFLICT (email) DO UPDATE SET
  auth_id = EXCLUDED.auth_id,
  username = COALESCE(NULLIF(public.users.username, ''), EXCLUDED.username),
  phone = COALESCE(NULLIF(public.users.phone, ''), EXCLUDED.phone);

-- 3) Automatic Trigger: whenever a user is created/updated in Authentication -> Users, sync to public.users
CREATE OR REPLACE FUNCTION public.fn_sync_auth_user_to_public()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_username TEXT;
  v_phone TEXT;
  v_role TEXT;
  v_approved BOOLEAN;
  v_gps BOOLEAN;
BEGIN
  v_username := COALESCE(
    NULLIF(NEW.raw_user_meta_data->>'username', ''),
    NULLIF(NEW.raw_user_meta_data->>'full_name', ''),
    NULLIF(NEW.raw_user_meta_data->>'name', ''),
    NULLIF(SPLIT_PART(COALESCE(NEW.email, ''), '@', 1), ''),
    'مستخدم'
  );
  v_phone := COALESCE(NULLIF(NEW.phone, ''), NULLIF(NEW.raw_user_meta_data->>'phone', ''), '');
  v_role := COALESCE(NULLIF(NEW.raw_user_meta_data->>'role', ''), NULLIF(NEW.raw_app_meta_data->>'role', ''), 'rep');
  v_approved := COALESCE((NEW.raw_user_meta_data->>'approved')::boolean, true);
  v_gps := COALESCE((NEW.raw_user_meta_data->>'tracking_enabled')::boolean, true);

  INSERT INTO public.users (auth_id, username, phone, email, password, role, approved, tracking_enabled)
  VALUES (NEW.id, v_username, v_phone, NEW.email, '', v_role, v_approved, v_gps)
  ON CONFLICT (email) DO UPDATE SET
    auth_id = EXCLUDED.auth_id,
    username = COALESCE(NULLIF(public.users.username, ''), EXCLUDED.username),
    phone = COALESCE(NULLIF(public.users.phone, ''), EXCLUDED.phone);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_sync ON auth.users;
CREATE TRIGGER on_auth_user_sync
  AFTER INSERT OR UPDATE ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_sync_auth_user_to_public();

-- 4) Invoices / Shipments table
CREATE TABLE IF NOT EXISTS public.invoices (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  m TEXT,
  "اسم العميل" TEXT,
  "العنوان" TEXT,
  "الزون" TEXT,
  "المنتج" TEXT,
  "الهاتف" TEXT,
  "هاتف بديل" TEXT,
  "المبلغ" NUMERIC DEFAULT 0,
  "المدفوع" NUMERIC DEFAULT 0,
  "الصافي" NUMERIC DEFAULT 0,
  "الشحن" NUMERIC DEFAULT 0,
  "عمولة المندوب" NUMERIC DEFAULT 0,
  "عدد" INTEGER DEFAULT 1,
  "الراسل" TEXT,
  "كود الشحنة" TEXT,
  "المندوب" TEXT,
  "الموظف" TEXT,
  "اسم الموظف" TEXT,
  "نوع المندوب" TEXT,
  "الحالة" TEXT DEFAULT 'قيد التوصيل',
  "سبب الحالة" TEXT,
  "ملاحظات" TEXT,
  "اليومية" TEXT,
  "تقفيل" TEXT DEFAULT 'لا',
  "تاريخ التحديث" TEXT,
  "ارشيف" BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invoices_daily ON public.invoices ("اليومية");
CREATE INDEX IF NOT EXISTS idx_invoices_rep ON public.invoices ("المندوب");
CREATE INDEX IF NOT EXISTS idx_invoices_archive ON public.invoices ("ارشيف");

ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "allow_all_invoices" ON public.invoices;
CREATE POLICY "allow_all_invoices" ON public.invoices
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
GRANT ALL ON public.invoices TO anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.invoices_id_seq TO anon, authenticated;

-- 5) RPC Functions for Dashboard & Archive Stats
CREATE OR REPLACE FUNCTION public.get_daily_summary()
RETURNS TABLE("اليومية" TEXT, total BIGINT, is_archived BOOLEAN)
LANGUAGE SQL STABLE AS $$
  SELECT
    "اليومية",
    COUNT(*) AS total,
    BOOL_OR(COALESCE("ارشيف", false)) AS is_archived
  FROM public.invoices
  WHERE "اليومية" IS NOT NULL AND "اليومية" <> ''
  GROUP BY "اليومية";
$$;

CREATE OR REPLACE FUNCTION public.get_archive_summary()
RETURNS TABLE(status TEXT, cnt BIGINT, paid_sum NUMERIC, commission_sum NUMERIC)
LANGUAGE SQL STABLE AS $$
  SELECT
    COALESCE(NULLIF("الحالة", ''), 'غير محدد') AS status,
    COUNT(*) AS cnt,
    SUM(COALESCE("المدفوع", 0)) FILTER (WHERE "الحالة" IN ('تم', 'تعديل سعر', 'شحن')) AS paid_sum,
    SUM(COALESCE("عمولة المندوب", 0)) FILTER (WHERE "الحالة" IN ('تم', 'تعديل سعر', 'شحن')) AS commission_sum
  FROM public.invoices
  WHERE COALESCE("ارشيف", false) = true
  GROUP BY 1;
$$;

CREATE OR REPLACE FUNCTION public.get_archive_daily_summary()
RETURNS TABLE("اليومية" TEXT, cnt BIGINT, remittance NUMERIC)
LANGUAGE SQL STABLE AS $$
  SELECT
    "اليومية",
    COUNT(*) AS cnt,
    SUM(COALESCE("المدفوع", 0)) FILTER (WHERE "الحالة" IN ('تم', 'تعديل سعر', 'شحن'))
      - SUM(COALESCE("عمولة المندوب", 0)) FILTER (WHERE "الحالة" IN ('تم', 'تعديل سعر', 'شحن')) AS remittance
  FROM public.invoices
  WHERE COALESCE("ارشيف", false) = true
    AND "اليومية" IS NOT NULL AND "اليومية" <> ''
  GROUP BY "اليومية";
$$;

CREATE OR REPLACE FUNCTION public.get_archive_rep_summary()
RETURNS TABLE("المندوب" TEXT, cnt BIGINT, commission NUMERIC, remittance NUMERIC)
LANGUAGE SQL STABLE AS $$
  SELECT
    COALESCE(NULLIF("المندوب", ''), 'غير محدد') AS "المندوب",
    COUNT(*) AS cnt,
    SUM(COALESCE("عمولة المندوب", 0)) FILTER (WHERE "الحالة" IN ('تم', 'تعديل سعر', 'شحن')) AS commission,
    SUM(COALESCE("المدفوع", 0)) FILTER (WHERE "الحالة" IN ('تم', 'تعديل سعر', 'شحن'))
      - SUM(COALESCE("عمولة المندوب", 0)) FILTER (WHERE "الحالة" IN ('تم', 'تعديل سعر', 'شحن')) AS remittance
  FROM public.invoices
  WHERE COALESCE("ارشيف", false) = true
  GROUP BY 1
  ORDER BY cnt DESC;
$$;

GRANT EXECUTE ON FUNCTION public.get_daily_summary() TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.get_archive_summary() TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.get_archive_daily_summary() TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.get_archive_rep_summary() TO authenticated, anon;

-- 6) Rep Call & WhatsApp Logs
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

-- 7) Rep Live GPS Locations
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

-- 8) Web Push Subscriptions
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

-- 9) Shipment Addition / Assignment / Modification Audit Log + Trigger
CREATE TABLE IF NOT EXISTS public.shipment_audit_logs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  shipment_id TEXT NOT NULL,
  shipment_code TEXT,
  customer_name TEXT,
  rep_name TEXT,
  actor_name TEXT,
  action_type TEXT NOT NULL DEFAULT 'updated',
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

-- 10) Reload PostgREST schema cache immediately
NOTIFY pgrst, 'reload schema';
