-- BANDY — 파이어스토어에서 옮겨 온 표
--
-- 왜 이 모양인가
--
-- 지금 서버는 파이어스토어 모양으로 7,975줄입니다. 부르는 자리를 전부
-- 고쳐 쓰면 오래 걸리고, 한 군데만 틀려도 운영에서 조용히 빕니다.
-- 그래서 각 모음을 `id` + `data jsonb` 한 쌍으로 받습니다. 어댑터가
-- 파이어스토어와 똑같이 움직이므로 부르는 자리는 한 줄도 안 바꿉니다.
--
-- 다만 통짜 jsonb 로만 두면 포스트그레스를 쓰는 뜻이 없어집니다. 그래서
-- 실제로 거르는 칸만 **생성 칸**으로 꺼내 지수를 겁니다. 값은 여전히
-- jsonb 하나에만 있으므로 둘이 어긋날 수가 없습니다.
--
-- 거르는 칸은 세어 보고 골랐습니다:
--   clubId 8, status 6, toClubId 5, fromClubId 5, userId 4,
--   university 2, shareCode 2, category 2, cardIds 2, phone 1, kind 1

create extension if not exists pg_trgm;

-- ───────────────────────── 공통 ─────────────────────────

create or replace function bandy_touch() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

-- 모음 하나를 만드는 틀.
-- 파이어스토어 문서 이름이 그대로 id 입니다 (예: 광운대학교-노을).
create or replace function bandy_collection(name text) returns void as $$
begin
  execute format($f$
    create table if not exists %I (
      id         text primary key,
      data       jsonb not null default '{}'::jsonb,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    )
  $f$, name);

  execute format($f$
    drop trigger if exists %I on %I
  $f$, name || '_touch', name);

  execute format($f$
    create trigger %I before update on %I
    for each row execute function bandy_touch()
  $f$, name || '_touch', name);

  -- 아무 칸으로나 거를 수 있게. 생성 칸을 안 만든 칸도 느리지만 돕니다.
  execute format($f$
    create index if not exists %I on %I using gin (data jsonb_path_ops)
  $f$, name || '_data_gin', name);
end;
$$ language plpgsql;

-- 자주 거르는 칸을 꺼냅니다. jsonb 가 참이고 이건 그 그림자입니다.
create or replace function bandy_lookup(tbl text, field text) returns void as $$
begin
  execute format($f$
    alter table %I add column if not exists %I text
      generated always as (data ->> %L) stored
  $f$, tbl, field, field);

  execute format($f$
    create index if not exists %I on %I (%I)
  $f$, tbl || '_' || field || '_idx', tbl, field);
end;
$$ language plpgsql;

-- ───────────────────────── 표 ─────────────────────────

select bandy_collection('clubs');
select bandy_lookup('clubs', 'university');
select bandy_lookup('clubs', 'status');
select bandy_lookup('clubs', 'category');

select bandy_collection('clubEvents');
select bandy_lookup('clubEvents', 'clubId');
select bandy_lookup('clubEvents', 'status');

select bandy_collection('clubMembers');
select bandy_lookup('clubMembers', 'clubId');
select bandy_lookup('clubMembers', 'userId');

select bandy_collection('clubJoins');
select bandy_lookup('clubJoins', 'clubId');
select bandy_lookup('clubJoins', 'userId');
select bandy_lookup('clubJoins', 'state');
select bandy_lookup('clubJoins', 'kind');

select bandy_collection('clubFollows');
select bandy_lookup('clubFollows', 'clubId');
select bandy_lookup('clubFollows', 'userId');

select bandy_collection('clubConnections');
select bandy_lookup('clubConnections', 'fromClubId');
select bandy_lookup('clubConnections', 'toClubId');
select bandy_lookup('clubConnections', 'status');

select bandy_collection('clubVerifications');
select bandy_lookup('clubVerifications', 'clubId');

select bandy_collection('eventReservations');
select bandy_lookup('eventReservations', 'eventId');
select bandy_lookup('eventReservations', 'status');
select bandy_lookup('eventReservations', 'phone');

select bandy_collection('bookings');
select bandy_lookup('bookings', 'status');

select bandy_collection('profileCards');
select bandy_lookup('profileCards', 'shareCode');

select bandy_collection('profileExchanges');

select bandy_collection('chat');
select bandy_collection('meta');
select bandy_collection('onlineUsers');
select bandy_collection('rateLimits');

-- ───────────────────────── 사람 ─────────────────────────

/*
  가입한 사람. 파이어스토어에는 이 표가 없었습니다 — 닉네임도 학교도
  약관 동의도 브라우저에만 있었고, 기록을 지우면 사라졌습니다.

  id 는 쪽지에 적히는 그대로입니다: 카카오는 카카오 id, 이메일은
  `email:<주소>`.
*/
create table if not exists users (
  id            text primary key,
  nickname      text not null default '',
  who           text not null default '',   -- student | alumni | worker | other
  school        text not null default '',
  department    text not null default '',
  onboarded     boolean not null default false,
  -- 약관에 동의했다는 증거. 서버에 없으면 받았다고 말할 수가 없습니다
  agreed_terms_at   timestamptz,
  agreed_privacy_at timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

drop trigger if exists users_touch on users;
create trigger users_touch before update on users
for each row execute function bandy_touch();

-- ───────────────────────── 잠그기 ─────────────────────────

/*
  모든 표를 잠급니다.

  밴디는 슈퍼베이스 로그인을 안 씁니다 — 우리가 직접 만든 HMAC 쪽지로
  사람을 가립니다. 그래서 RLS 가 볼 `auth.uid()` 가 없고, 규칙으로
  사람을 가를 수가 없습니다.

  서버는 service_role 로 붙어서 RLS 를 지나갑니다. 그 키는 브라우저에
  절대 안 나갑니다. anon 키로 붙는 쪽은 아무것도 못 봅니다 — 그게
  맞습니다. 브라우저는 우리 API 만 부릅니다.
*/
do $$
declare t text;
begin
  for t in
    select tablename from pg_tables
    where schemaname = 'public'
      and tablename in (
        'clubs','clubEvents','clubMembers','clubJoins','clubFollows',
        'clubConnections','clubVerifications','eventReservations','bookings',
        'profileCards','profileExchanges','chat','meta','onlineUsers',
        'rateLimits','users'
      )
  loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
  end loop;
end $$;
