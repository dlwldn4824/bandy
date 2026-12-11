-- users 를 다른 모음과 같은 모양으로.
--
-- 처음에는 칸을 하나씩 둔 표로 만들었습니다. 그런데 어댑터는
-- id + data jsonb 짜리만 다룹니다 — db.collection('users') 가 바로
-- 「모르는 모양」으로 깨집니다.
--
-- 비어 있을 때 바꿉니다. 자주 거르는 칸만 생성 칸으로 꺼냅니다.

drop table if exists public.users;

select bandy_collection('users');
select bandy_lookup('users', 'kakaoId');
select bandy_lookup('users', 'email');
select bandy_lookup('users', 'school');

alter table public.users enable row level security;
alter table public.users force row level security;
