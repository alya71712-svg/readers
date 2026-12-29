-- ============================================================
-- حماية الكتابة: لا تُقبل الكتابة إلا برمز مزامنة مسجَّل مسبقاً.
-- يُنفَّذ بعد supabase-setup.sql و supabase-custom-readers.sql.
-- منقول عن القاعدة الحيّة (2026-12-29). لا يحوي أي رمز أو بصمة.
--
-- مهم: بعد التنفيذ على مشروع جديد تكون القائمة فارغة فتُرفض كل كتابة،
-- إلى أن تضيف بصمة SHA-256 لرمزك:
--   insert into public.sync_allowed_codes(code_hash) values ('<بصمة رمزك>');
-- ============================================================

create table if not exists public.sync_allowed_codes (
  code_hash text primary key
);
alter table public.sync_allowed_codes enable row level security;
revoke all on table public.sync_allowed_codes from anon, authenticated;

create or replace function public.check_sync_code()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.sync_allowed_codes where code_hash = new.code_hash) then
    raise exception 'sync code not allowed';
  end if;
  return new;
end $$;

drop trigger if exists allowed_code on public.reader_sync;
create trigger allowed_code before insert or update on public.reader_sync
  for each row execute function public.check_sync_code();
drop trigger if exists allowed_code on public.reader_custom;
create trigger allowed_code before insert or update on public.reader_custom
  for each row execute function public.check_sync_code();
drop trigger if exists allowed_code on public.reader_custom_chunks;
create trigger allowed_code before insert or update on public.reader_custom_chunks
  for each row execute function public.check_sync_code();
