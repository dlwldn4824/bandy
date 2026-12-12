-- 공연장이 비워 둔 날, 그리고 그 날에 들어온 동아리 지원.
--
-- 밴디의 절반인 길인데 서버가 아예 없었습니다 (server/lib/venueDaysApi.js).
-- 공연장 쪽 화면은 적어 둔 지원 팀을 보여 주고, 동아리의 「지원하기」 는
-- 기기 안에만 남았습니다.
--
-- 두 모음 다 .where() 로 거릅니다 — venueOpenDays 는 venueId,
-- venueDayApplications 는 venueId · clubId · dayId. 거르는 칸에 지수를
-- 둡니다. 날짜(at)로는 거르지 않고 읽어서 코드에서 자릅니다 — 어댑터가
-- `>=` 를 못 다루기 때문입니다.

select bandy_collection('venueOpenDays');
select bandy_collection('venueDayApplications');

select bandy_lookup('venueOpenDays', 'venueId');
select bandy_lookup('venueDayApplications', 'venueId');
select bandy_lookup('venueDayApplications', 'clubId');
select bandy_lookup('venueDayApplications', 'dayId');

alter table "venueOpenDays"        enable row level security;
alter table "venueDayApplications" enable row level security;

alter table "venueOpenDays"        force row level security;
alter table "venueDayApplications" force row level security;

-- 공연 당일 공지 (server/lib/showNoticesApi.js).
--
-- 「공지 쓰기」 가 화면 상태로만 남아서 새로 고치면 사라졌습니다. 공연
-- 당일에 집합 시간을 바꿔 올리고 화면을 닫으면 그걸로 끝이었습니다.
select bandy_collection('showNotices');
select bandy_lookup('showNotices', 'eventId');

alter table "showNotices" enable row level security;
alter table "showNotices" force row level security;
