-- 그림을 두는 통.
--
-- 전에는 글자는 슈퍼베이스, 그림은 파이어베이스로 갈라져 있었습니다.
-- 두 군데를 다 챙겨야 하고 요금도 두 군데서 나옵니다. 한곳으로 모읍니다.
--
-- 공개 통입니다 — 포스터는 예매 링크를 받은 사람 누구나 봐야 하는
-- 그림이라, 주소를 숨기는 것이 지키는 일이 되지 않습니다. 대신 파일
-- 이름에 임의의 글자를 넣어 남의 것을 훑지 못하게 합니다.
--
-- 크기와 종류는 통에서 막습니다. 서버가 한 번 보고 통이 한 번 더 봅니다.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'bandy',
  'bandy',
  true,
  1500000,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
