-- OMT 코칭 앱 데이터베이스 설정
-- Supabase 왼쪽 메뉴 SQL Editor → New query 에 전부 붙여넣고 Run 을 누르세요. (여러 번 실행해도 안전합니다)

-- 1) 모든 기록을 담는 표
create table if not exists public.docs (
  col text not null,          -- 종류 (athletes, meds, daily, checkins ...)
  id text not null,
  ath text,                   -- 어느 회원의 기록인지
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (col, id)
);
create index if not exists docs_ath_idx on public.docs (ath);
alter table public.docs replica identity full;

-- 2) 트레이너 계정, 회원 기기 연결 표
create table if not exists public.trainers (uid uuid primary key references auth.users on delete cascade);
create table if not exists public.member_links (
  uid uuid primary key references auth.users on delete cascade,
  ath text not null,
  created_at timestamptz not null default now()
);

-- 3) 도우미 함수
create or replace function public.is_trainer() returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.trainers where uid = auth.uid()) $$;

create or replace function public.my_ath() returns text
language sql stable security definer set search_path = public as
$$ select ath from public.member_links where uid = auth.uid() $$;

-- 처음 가입한 이메일 계정 1개만 트레이너가 됩니다 (그 뒤로는 아무도 못 가져감)
create or replace function public.claim_trainer() returns boolean
language plpgsql security definer set search_path = public as
$$ begin
  if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false) then return false; end if;
  if exists (select 1 from public.trainers) then return exists (select 1 from public.trainers where uid = auth.uid()); end if;
  insert into public.trainers(uid) values (auth.uid());
  return true;
end $$;

-- 회원 코드로 이 기기를 그 회원에게 연결
create or replace function public.join_with_code(p_code text) returns text
language plpgsql security definer set search_path = public as
$$ declare a text;
begin
  if auth.uid() is null then return null; end if;
  select id into a from public.docs
   where col = 'athletes' and upper(replace(data->>'code',' ','')) = upper(replace(p_code,' ',''))
     and length(coalesce(data->>'code','')) >= 4
   limit 1;
  if a is null then return null; end if;
  insert into public.member_links(uid, ath) values (auth.uid(), a)
    on conflict (uid) do update set ath = excluded.ath, created_at = now();
  return a;
end $$;

-- 4) 보안 규칙: 트레이너는 전부, 회원은 자기 것만
alter table public.docs enable row level security;
alter table public.trainers enable row level security;
alter table public.member_links enable row level security;

drop policy if exists trainer_all on public.docs;
create policy trainer_all on public.docs for all to authenticated
  using (public.is_trainer()) with check (public.is_trainer());

drop policy if exists member_read on public.docs;
create policy member_read on public.docs for select to authenticated
  using (ath = public.my_ath() and col in ('athletes','meds','workouts','diet','daily','logs','weeks','checkins','notes'));

drop policy if exists member_insert on public.docs;
create policy member_insert on public.docs for insert to authenticated
  with check (ath = public.my_ath() and col in ('daily','logs','checkins'));

drop policy if exists member_update on public.docs;
create policy member_update on public.docs for update to authenticated
  using (ath = public.my_ath() and col in ('daily','logs','checkins'))
  with check (ath = public.my_ath() and col in ('daily','logs','checkins'));

drop policy if exists trainers_self on public.trainers;
create policy trainers_self on public.trainers for select to authenticated using (uid = auth.uid());
drop policy if exists links_self on public.member_links;
create policy links_self on public.member_links for select to authenticated using (uid = auth.uid() or public.is_trainer());

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.docs to authenticated;
grant select on public.trainers, public.member_links to authenticated;
grant execute on function public.is_trainer, public.my_ath, public.claim_trainer, public.join_with_code(text) to authenticated;

-- 5) 실시간 반영
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; end $$;

-- 6) 사진 보관함 (비공개)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 10485760, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

drop policy if exists photos_trainer on storage.objects;
create policy photos_trainer on storage.objects for all to authenticated
  using (bucket_id = 'photos' and public.is_trainer())
  with check (bucket_id = 'photos' and public.is_trainer());

drop policy if exists photos_member_read on storage.objects;
create policy photos_member_read on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = public.my_ath());

drop policy if exists photos_member_insert on storage.objects;
create policy photos_member_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = public.my_ath());

-- 7) 시작용 샘플 회원 (코드 OMT123) — 필요 없으면 앱에서 삭제하세요
insert into public.docs(col,id,ath,data) values
 ('athletes','sample1','sample1','{"name":"샘플 회원","memo":"예시 데이터 · 지워도 됩니다","code":"OMT123","created":1797600000000}'),
 ('meds','sampleA','sample1','{"ath":"sample1","name":"멀티비타민 (예시)","dose":"1정","route":"아침 식후","pat":"daily","start":"2026-12-21","end":"","days":[],"color":"#00a86b","memo":"","skip":[],"extra":[],"created":1797600000001}'),
 ('diet','sample1','sample1','{"ath":"sample1","menu":["08:00 아침 → 현미밥 150g + 닭가슴살 100g + 채소","12:30 점심 → 일반식 (밥 반 공기, 단백질 반찬 위주)","16:00 간식 → 그릭요거트 + 바나나","19:00 저녁 → 소고기 150g + 고구마 150g + 샐러드"]}')
on conflict do nothing;
