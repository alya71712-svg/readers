-- بصمة نص كتب محدَّدة (SHA-256) كي يقارن «استرجاع من نسخة» النصوص دون تنزيلها.
-- يُنفَّذ بعد supabase-setup.sql. قراءة فقط، ولا يرى إلا صفوف صاحب رمز المزامنة.
-- على دفعات (20 كتاباً): بصمة كل الكتب دفعة واحدة تتجاوز مهلة دور anon.
drop function if exists public.rs_digests(text);
create or replace function public.rs_digests(p_hash text, p_keys text[])
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(reader_key,
           encode(sha256(convert_to(
             coalesce(payload->'book'->>'content','') || chr(1) || coalesce(payload->'book'->>'title',''), 'UTF8')), 'hex')), '{}'::jsonb)
  from public.reader_sync
  where code_hash = p_hash and reader_key = any(p_keys[1:20]) and reader_key like 'ub:%'
    and jsonb_typeof(payload->'book') = 'object';
$$;
revoke all on function public.rs_digests(text, text[]) from public;
grant execute on function public.rs_digests(text, text[]) to anon, authenticated;
