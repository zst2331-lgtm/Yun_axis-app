-- 개인정보 동의 기록 저장 (setup.sql을 실행한 뒤 한 번 실행)
-- Supabase 왼쪽 메뉴 SQL Editor → New query 에 전부 붙여넣고 Run 을 누르세요. (여러 번 실행해도 안전합니다)
-- 회원 기록과 기존 설정은 바꾸지 않습니다. (맨 아래는 앱에서 회원을 삭제할 때 쓰는 함수를 만드는 것이고, 실행해도 아무것도 지우지 않습니다)

-- 동의 기록: 고치거나 지우지 않고 한 줄씩 쌓습니다. 회원별 마지막 줄이 현재 상태입니다.
create table if not exists public.consents (
  id bigint generated always as identity primary key,
  ath text not null,                       -- 회원
  uid uuid not null,                       -- 동의한 기기
  kind text not null check (kind in ('agree','withdraw')),
  version text not null,                   -- 문구 버전
  items jsonb not null default '{}',       -- 항목별 동의 여부
  under14 boolean not null default false,
  guardian jsonb,                          -- 만 14세 미만일 때 보호자 동의 확인 내용
  content text not null default '',        -- 그때 화면에 보인 문구 전체
  created_at timestamptz not null default now()
);
create index if not exists consents_ath_idx on public.consents (ath, id desc);

alter table public.consents enable row level security;
drop policy if exists consents_read on public.consents;
create policy consents_read on public.consents for select to authenticated
  using (public.is_trainer() or ath = public.my_ath());
revoke all on public.consents from anon, authenticated;
grant select on public.consents to authenticated;

-- 저장은 이 함수로만 합니다. 회원, 시각은 서버가 정하므로 앱에서 바꿀 수 없습니다.
create or replace function public.save_consent(p_kind text, p_version text, p_items jsonb, p_under14 boolean, p_content text)
returns timestamptz
language plpgsql security definer set search_path = public as
$$ declare a text; g jsonb; t timestamptz; r jsonb;
begin
  a := public.my_ath();
  if a is null then raise exception 'not_member'; end if;
  if p_kind not in ('agree','withdraw') then raise exception 'bad_kind'; end if;
  if length(coalesce(p_version,'')) not between 1 and 20 or length(coalesce(p_content,'')) > 20000 then raise exception 'bad_input'; end if;
  if p_kind = 'withdraw' then r := '{}'; else
    r := jsonb_build_object(
      'basic',  coalesce(p_items->'basic'  = 'true', false),
      'health', coalesce(p_items->'health' = 'true', false),
      'abroad', coalesce(p_items->'abroad' = 'true', false),
      'promo',  coalesce(p_items->'promo'  = 'true', false),
      'ai',     coalesce(p_items->'ai'     = 'true', false));
    if not ((r->>'basic')::boolean and (r->>'health')::boolean and (r->>'abroad')::boolean) then raise exception 'need_required'; end if;
    if coalesce(p_under14, false) then
      select data->'guardian' into g from public.docs where col = 'athletes' and id = a;
      if g is null or g = 'null' then raise exception 'need_guardian'; end if;
    end if;
  end if;
  insert into public.consents(ath, uid, kind, version, items, under14, guardian, content)
    values (a, auth.uid(), p_kind, p_version, r, coalesce(p_under14, false), g, coalesce(p_content,''))
    returning created_at into t;
  return t;
end $$;
revoke execute on function public.save_consent(text,text,jsonb,boolean,text) from public, anon;
grant execute on function public.save_consent(text,text,jsonb,boolean,text) to authenticated;

-- 회원 전체 삭제: 트레이너가 앱의 '회원 삭제' 창에서 확인했을 때만 실행됩니다. (사진 파일은 앱이 따로 지웁니다)
create or replace function public.delete_member(p_ath text) returns integer
language plpgsql security definer set search_path = public as
$$ declare n integer;
begin
  if not public.is_trainer() then raise exception 'not_trainer'; end if;
  if coalesce(p_ath,'') = '' then raise exception 'bad_input'; end if;
  delete from public.member_links where ath = p_ath;  -- 회원 휴대폰 연결부터 끊음
  delete from public.docs where ath = p_ath;
  get diagnostics n = row_count;
  delete from public.consents where ath = p_ath;
  return n;
end $$;
revoke execute on function public.delete_member(text) from public, anon;
grant execute on function public.delete_member(text) to authenticated;
