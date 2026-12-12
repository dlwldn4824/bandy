-- 공연진 명단이 남을 자리.
--
-- 그 공연에 서는 부원입니다. 운영진과 다릅니다 — 공연이 몇 시에 어디서
-- 열리고 무슨 곡을 하는지는 봐야 하지만, 예매자 명단·입금 확인·정산에는
-- 들어갈 일이 없습니다. 부원 문서의 role 을 manager 로 올려서 해결하면
-- 공연 하나에 서려고 받은 권한이 공연이 끝나도 남습니다. 그래서 공연마다
-- 따로 적습니다.
--
-- 표 이름은 `server/lib/supabaseDb.js` 의 TABLES 에도 같이 넣었습니다.
-- 빠뜨리면 어댑터가 「모르는 모음」 으로 던져서 그 길이 통째로 500 이
-- 됩니다 (emailAuthCodes 때 겪은 그것).

select bandy_collection('eventCrew');

-- 거르는 칸.
--
-- eventId: 한 공연의 명단을 한 번에 읽습니다 (운영진 화면, 공연진 화면).
-- userId:  「내가 서는 공연」 — 내 티켓 화면이 내 줄만 찾습니다.
select bandy_lookup('eventCrew', 'eventId');
select bandy_lookup('eventCrew', 'userId');

alter table "eventCrew" enable row level security;
alter table "eventCrew" force row level security;
