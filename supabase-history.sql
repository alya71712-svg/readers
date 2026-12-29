-- سجل نسخ التظليلات والإشارات والملاحظات. يُنفَّذ بعد supabase-setup.sql.
-- قبل أي تغيير أو حذف لبيانات قارئ تُحفظ النسخة القديمة تلقائياً. لا وصول مباشر للجدول.
create table if not exists public.reader_sync_history (
  id         bigint generated always as identity primary key,
  code_hash  text        not null,
  reader_key text        not null,
  payload    jsonb       not null,
  saved_at   timestamptz not null default now()
);
create index if not exists reader_sync_history_key on public.reader_sync_history (code_hash, reader_key, id desc);
alter table public.reader_sync_history enable row level security;
revoke all on table public.reader_sync_history from anon, authenticated;

create or replace function public.keep_sync_history()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.reader_key !~ '^myreader_userdata_[a-z0-9_-]+_v1$' then return null; end if;
  if tg_op = 'UPDATE'
     and (old.payload->'bookmarks') is not distinct from (new.payload->'bookmarks')
     and (old.payload->'notes') is not distinct from (new.payload->'notes') then
    return null;   -- تغيّر موضع القراءة فقط
  end if;
  insert into public.reader_sync_history(code_hash, reader_key, payload) values (old.code_hash, old.reader_key, old.payload);
  -- يُبقى: آخر 500 نسخة لكل قارئ، وآخر نسخة من كل يوم بلا حد
  delete from public.reader_sync_history h
   where h.code_hash = old.code_hash and h.reader_key = old.reader_key
     and h.id not in (select id from public.reader_sync_history where code_hash = old.code_hash and reader_key = old.reader_key order by id desc limit 500)
     and h.id not in (select max(id) from public.reader_sync_history where code_hash = old.code_hash and reader_key = old.reader_key group by saved_at::date);
  return null;
end $$;
revoke all on function public.keep_sync_history() from public, anon, authenticated;

drop trigger if exists keep_history on public.reader_sync;
create trigger keep_history after update or delete on public.reader_sync
  for each row execute function public.keep_sync_history();

-- كل الصيغ التي مرّت بها كل إشارة (لكل قارئ) عبر السجل
create or replace function public.rs_history(p_hash text)
returns jsonb language sql security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('reader', reader_key, 'item', item, 'saved_at', saved_at)), '[]'::jsonb)
  from (
    select distinct on (h.reader_key, b->>'bookId', b->>'ts', coalesce(b->>'note',''))
           h.reader_key, b as item, h.saved_at
    from public.reader_sync_history h,
         lateral jsonb_array_elements(case when jsonb_typeof(h.payload->'bookmarks') = 'array' then h.payload->'bookmarks' else '[]'::jsonb end) b
    where h.code_hash = p_hash
    order by h.reader_key, b->>'bookId', b->>'ts', coalesce(b->>'note',''), h.id desc
  ) x;
$$;
revoke all on function public.rs_history(text) from public;
grant execute on function public.rs_history(text) to anon, authenticated;

-- نسخة أولى من الموجود الآن
insert into public.reader_sync_history(code_hash, reader_key, payload)
select s.code_hash, s.reader_key, s.payload from public.reader_sync s
where s.reader_key ~ '^myreader_userdata_[a-z0-9_-]+_v1$'
  and not exists (select 1 from public.reader_sync_history h where h.code_hash = s.code_hash and h.reader_key = s.reader_key);
