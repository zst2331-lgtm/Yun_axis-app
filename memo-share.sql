-- 트레이너가 캘린더에 적은 날짜 메모를 회원도 볼 수 있게 합니다 (회원은 자기 메모만, 읽기만).
drop policy if exists member_read on public.docs;
create policy member_read on public.docs for select to authenticated
  using (ath = public.my_ath() and col in ('athletes','meds','workouts','diet','daily','logs','weeks','checkins','notes'));
