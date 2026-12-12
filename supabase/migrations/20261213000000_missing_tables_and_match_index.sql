-- 빠진 표와, 어댑터가 실제로 쓰는 모양의 색인.
--
-- 1. 표가 없던 모음 여섯. 이대로 슈퍼베이스로 바꾸면 그 길이 「모르는
--    모음」 으로 500 이 됐습니다 — 알림 켜기(pushTokens), 은행 입금 알림
--    전달(depositHooks), 문자 인증(phoneAuthCodes), 예매 자리 칸
--    (eventSeatShards), 옛 앱의 bookingInfo · performanceData.
--    `server/lib/supabaseDb.js` 의 SUPABASE_TABLES 에도 같이 넣었습니다.
--
-- 2. 색인. bandy_lookup 은 글자 칸을 따로 만들어 거기에 색인을 겁니다.
--    그런데 어댑터는 `data -> '칸'` 을 jsonb 로 견줍니다. 모양이 달라서
--    포스트그레스가 그 색인을 못 썼고, 거를 때마다 표를 처음부터 끝까지
--    읽었습니다. 어댑터가 쓰는 모양 그대로 색인을 겁니다 (bandy_match).
--    배열에 든 값을 찾는 두 곳(bookerClubIds, cardIds)은 GIN 입니다.


select bandy_collection('pushTokens');
select bandy_collection('depositHooks');
select bandy_collection('phoneAuthCodes');
select bandy_collection('eventSeatShards');
select bandy_collection('bookingInfo');
select bandy_collection('performanceData');
alter table "pushTokens" enable row level security;
alter table "pushTokens" force row level security;
alter table "depositHooks" enable row level security;
alter table "depositHooks" force row level security;
alter table "phoneAuthCodes" enable row level security;
alter table "phoneAuthCodes" force row level security;
alter table "eventSeatShards" enable row level security;
alter table "eventSeatShards" force row level security;
alter table "bookingInfo" enable row level security;
alter table "bookingInfo" force row level security;
alter table "performanceData" enable row level security;
alter table "performanceData" force row level security;

create or replace function bandy_match(tbl text, field text) returns void as $$
begin
  execute format(
    'create index if not exists %I on %I ((data -> %L))',
    tbl || '_' || field || '_jx', tbl, field
  );
end;
$$ language plpgsql;

create or replace function bandy_match_contains(tbl text, field text) returns void as $$
begin
  execute format(
    'create index if not exists %I on %I using gin ((data -> %L) jsonb_path_ops)',
    tbl || '_' || field || '_gx', tbl, field
  );
end;
$$ language plpgsql;

-- 앞으로 bandy_lookup 을 부르면 어댑터 모양의 색인도 같이 생깁니다
create or replace function bandy_lookup(tbl text, field text) returns void as $$
begin
  execute format($f$
    alter table %I add column if not exists %I text
      generated always as (data ->> %L) stored
  $f$, tbl, field, field);

  execute format($f$
    create index if not exists %I on %I (%I)
  $f$, tbl || '_' || field || '_idx', tbl, field);

  perform bandy_match(tbl, field);
end;
$$ language plpgsql;

select bandy_match('analytics_events', 'timestamp');
select bandy_match('bookings', 'status');
select bandy_match('clubConnections', 'fromClubId');
select bandy_match('clubConnections', 'status');
select bandy_match('clubConnections', 'toClubId');
select bandy_match('clubEvents', 'clubId');
select bandy_match('clubEvents', 'status');
select bandy_match('clubFollows', 'clubId');
select bandy_match('clubFollows', 'userId');
select bandy_match('clubJoins', 'clubId');
select bandy_match('clubJoins', 'kind');
select bandy_match('clubJoins', 'state');
select bandy_match('clubJoins', 'userId');
select bandy_match('clubMembers', 'clubId');
select bandy_match('clubMembers', 'userId');
select bandy_match('clubRecruits', 'clubId');
select bandy_match('clubRecruits', 'status');
select bandy_match('clubVerifications', 'clubId');
select bandy_match('clubs', 'category');
select bandy_match('clubs', 'connectionCount');
select bandy_match('clubs', 'joinCode');
select bandy_match('clubs', 'managerInviteCode');
select bandy_match('clubs', 'status');
select bandy_match('clubs', 'university');
select bandy_match('eventCrew', 'eventId');
select bandy_match('eventCrew', 'userId');
select bandy_match('eventGuestbook', 'eventId');
select bandy_match('eventReservations', 'autoNoteHash');
select bandy_match('eventReservations', 'autoPayInvoiceId');
select bandy_match('eventReservations', 'entryCode');
select bandy_match('eventReservations', 'eventId');
select bandy_match('eventReservations', 'phone');
select bandy_match('eventReservations', 'status');
select bandy_match('eventSeatShards', 'eventId');
select bandy_match('profileCards', 'shareCode');
select bandy_match('pushTokens', 'userId');
select bandy_match('reports', 'state');
select bandy_match('showNotices', 'eventId');
select bandy_match('users', 'email');
select bandy_match('users', 'kakaoId');
select bandy_match('users', 'school');
select bandy_match('venueDayApplications', 'clubId');
select bandy_match('venueDayApplications', 'dayId');
select bandy_match('venueDayApplications', 'venueId');
select bandy_match('venueOpenDays', 'venueId');
select bandy_match_contains('eventReservations', 'bookerClubIds');
select bandy_match_contains('profileExchanges', 'cardIds');
