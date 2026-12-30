-- 맞대고 흔들기 (`server/lib/shakeApi.js`).
--
-- shakeSessions: 흔든 기록과 짝짓기. 1분이면 쓸모가 없어지는 줄입니다.
-- showMeetings:  공연에서 만난 두 사람. 두 사람이 모두 수락했을 때만 생깁니다.
--
-- 표 이름은 `server/lib/supabaseDb.js` 의 SUPABASE_TABLES 에도 넣었습니다.

select bandy_collection('shakeSessions');
select bandy_collection('showMeetings');

select bandy_lookup('shakeSessions', 'eventId');
select bandy_match_contains('showMeetings', 'userIds');

alter table "shakeSessions" enable row level security;
alter table "shakeSessions" force row level security;
alter table "showMeetings" enable row level security;
alter table "showMeetings" force row level security;
