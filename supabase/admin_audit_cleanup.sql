-- تنظيف سجل التحديثات للمدير فقط (يُنفَّذ من التطبيق: الإدارة ← الاستهلاك)
-- لا يُضاف أي سياسة حذف على الجدول؛ الحذف فقط عبر هذه الدالة ويتحقق أن الدور admin.

create or replace function public.admin_audit_dailies()
returns table(daily text, cnt bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or coalesce(public.my_role(),'') <> 'admin' then
    raise exception 'forbidden';
  end if;
  return query
    select l.details->>'daily', count(*)
    from public.shipment_audit_logs l
    where coalesce(l.details->>'daily','') <> ''
    group by 1 order by 2 desc;
end $$;

-- p_mode: 'daily' | 'older' | 'all'. p_dry_run=true يعيد العدد فقط دون حذف.
create or replace function public.admin_audit_cleanup(p_mode text, p_daily text default null, p_days int default null, p_dry_run boolean default true)
returns bigint
language plpgsql security definer set search_path = public as $$
declare n bigint := 0;
begin
  if auth.uid() is null or coalesce(public.my_role(),'') <> 'admin' then
    raise exception 'forbidden';
  end if;
  if p_mode = 'daily' then
    if p_daily is null or btrim(p_daily) = '' then raise exception 'daily required'; end if;
    if p_dry_run then
      select count(*) into n from public.shipment_audit_logs where details->>'daily' = p_daily;
    else
      with d as (delete from public.shipment_audit_logs where details->>'daily' = p_daily returning 1) select count(*) into n from d;
    end if;
  elsif p_mode = 'older' then
    if p_days is null or p_days < 1 then raise exception 'days required'; end if;
    if p_dry_run then
      select count(*) into n from public.shipment_audit_logs where created_at < now() - make_interval(days => p_days);
    else
      with d as (delete from public.shipment_audit_logs where created_at < now() - make_interval(days => p_days) returning 1) select count(*) into n from d;
    end if;
  elsif p_mode = 'all' then
    if p_dry_run then
      select count(*) into n from public.shipment_audit_logs;
    else
      with d as (delete from public.shipment_audit_logs where id is not null returning 1) select count(*) into n from d;
    end if;
  else
    raise exception 'bad mode';
  end if;
  return n;
end $$;

revoke all on function public.admin_audit_dailies() from public, anon;
revoke all on function public.admin_audit_cleanup(text, text, int, boolean) from public, anon;
grant execute on function public.admin_audit_dailies() to authenticated;
grant execute on function public.admin_audit_cleanup(text, text, int, boolean) to authenticated;
