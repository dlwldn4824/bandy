-- 적은 글이 남을 자리 셋.
--
-- 이 셋이 없어서 화면 셋이 거짓말을 했습니다:
--
--   clubRecruits   모집 글. S5 의 「올리기」 가 임시 저장을 **지우고** 나갔습니다.
--                  어디에도 안 올라가서, 「임시 저장」 이 「올리기」 보다
--                  안전한 버튼이었습니다.
--   eventGuestbook 방명록. P6 의 「남기기」 가 그냥 뒤로 갔습니다. 공연장에서
--                  적은 말이 한 글자도 안 남았습니다.
--   reports        신고. 화면은 「24시간 안에 조치」 라고 적는데 신고가
--                  기기 안에만 쌓였습니다 — 아무에게도 안 닿았습니다.
--
-- 표 이름은 `server/lib/supabaseDb.js` 의 TABLES 에도 같이 넣었습니다.
-- 빠뜨리면 어댑터가 「모르는 모음」 으로 던져서 그 길이 통째로 500 이
-- 됩니다 (emailAuthCodes 때 겪은 그것).

select bandy_collection('clubRecruits');
select bandy_collection('eventGuestbook');
select bandy_collection('reports');

-- 거르는 칸.
--
-- clubRecruits: 교류 탭은 열려 있는 글만(status) 보여 주고, 우리 동아리
-- 글만 고치거나 내릴 수 있습니다(clubId).
select bandy_lookup('clubRecruits', 'clubId');
select bandy_lookup('clubRecruits', 'status');

-- eventGuestbook: 한 공연의 방명록을 한 번에 읽습니다.
select bandy_lookup('eventGuestbook', 'eventId');

-- reports: 운영자 화면이 아직 안 본 것부터 봅니다.
select bandy_lookup('reports', 'state');

alter table "clubRecruits"   enable row level security;
alter table "eventGuestbook" enable row level security;
alter table reports          enable row level security;

alter table "clubRecruits"   force row level security;
alter table "eventGuestbook" force row level security;
alter table reports          force row level security;
