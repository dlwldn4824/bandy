-- 빠져 있던 모음들.
--
-- 첫 스키마는 동아리·공연 쪽 16개만 만들었습니다. 그런데 api 라우터는
-- 그 밖에도 여덟 모음을 씁니다. 어댑터는 모르는 이름을 받으면 던지므로,
-- 이대로 DB_BACKEND 를 켰으면 그 길들이 전부 500 이 됐습니다.
--
-- 특히 emailAuthCodes 와 loginTokens 는 이메일 로그인 길입니다. 로그인이
-- 죽는 것이 제일 큰 문제였습니다.
--
-- 이 여덟은 .where() 로 거르지 않고 id 로만 읽어서, 생성 칸도 지수도
-- 필요 없습니다.

select bandy_collection('analytics_events');
select bandy_collection('drinkOrders');
select bandy_collection('emailAuthCodes');
select bandy_collection('loginTokens');
select bandy_collection('messages');
select bandy_collection('songComments');
select bandy_collection('userProfiles');
select bandy_collection('guests_v2');

alter table analytics_events  enable row level security;
alter table "drinkOrders"     enable row level security;
alter table "emailAuthCodes"  enable row level security;
alter table "loginTokens"     enable row level security;
alter table messages          enable row level security;
alter table "songComments"    enable row level security;
alter table "userProfiles"    enable row level security;
alter table guests_v2         enable row level security;

alter table analytics_events  force row level security;
alter table "drinkOrders"     force row level security;
alter table "emailAuthCodes"  force row level security;
alter table "loginTokens"     force row level security;
alter table messages          force row level security;
alter table "songComments"    force row level security;
alter table "userProfiles"    force row level security;
alter table guests_v2         force row level security;
