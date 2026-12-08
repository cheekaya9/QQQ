-- فحص مشروع Supabase: هل الجداول والدوال والـ Triggers والـ RLS موجودة؟
-- الاستخدام: Supabase Dashboard -> SQL Editor -> الصق الملف -> Run
-- النتيجة: صف لكل عنصر مع الحالة (OK / MISSING). هذا الفحص للقراءة فقط ولا يغيّر شيئاً.
-- إن ظهر أي MISSING شغّل supabase/00_full_setup.sql ثم أعد الفحص.

with
req_tables(name) as (values
  ('users'),('invoices'),('rep_locations'),('rep_call_logs'),
  ('shipment_audit_logs'),('push_subscriptions')),
req_funcs(name) as (values
  ('get_daily_summary'),('get_archive_summary'),('get_archive_daily_summary'),
  ('get_archive_rep_summary'),('fn_log_invoice_audit'),('fn_sync_auth_user_to_public')),
req_triggers(name) as (values ('trg_log_invoice_audit'),('on_auth_user_sync'))

select '1-جدول' as النوع, 'public.' || r.name as العنصر,
       case when c.oid is not null then 'OK' else 'MISSING' end as الحالة
from req_tables r
left join pg_class c on c.relname = r.name and c.relkind = 'r'
     and c.relnamespace = 'public'::regnamespace

union all
select '2-دالة', 'public.' || r.name || '()',
       case when exists (select 1 from pg_proc p
                         where p.proname = r.name and p.pronamespace = 'public'::regnamespace)
            then 'OK' else 'MISSING' end
from req_funcs r

union all
select '3-Trigger', r.name,
       case when exists (select 1 from pg_trigger t where t.tgname = r.name and not t.tgisinternal)
            then 'OK' else 'MISSING' end
from req_triggers r

union all
select '4-RLS مفعّل', 'public.' || r.name,
       case when c.oid is null then 'MISSING (الجدول غير موجود)'
            when c.relrowsecurity then 'OK' else 'OFF' end
from req_tables r
left join pg_class c on c.relname = r.name and c.relkind = 'r'
     and c.relnamespace = 'public'::regnamespace

union all
select '5-عدد الصفوف', 'public.' || r.name,
       case when c.oid is null then '-' else
         (xpath('/row/n/text()',
                query_to_xml(format('select count(*) as n from public.%I', r.name), false, true, '')))[1]::text
       end
from req_tables r
left join pg_class c on c.relname = r.name and c.relkind = 'r'
     and c.relnamespace = 'public'::regnamespace

order by 1, 2;
