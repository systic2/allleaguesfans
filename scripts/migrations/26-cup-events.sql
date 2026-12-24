-- 26: 컵대회·유럽대항전 일정 (docs/prd.md 대회 범위 P1, MATCH-04)
--
-- 컵 경기도 events_v2 에 함께 저장한다. 하부 리그 팀끼리의 국내 컵 경기는 저장만 하고 목록에서 숨긴다.
--   events_v2.isListed           : 경기 목록에 보일 경기인지 (scripts/sync/lib/cup-events.ts 가 정한다. 리그 경기는 항상 true)
--   events_v2.home/awayPenalties : 승부차기 점수. null = 승부차기가 없었거나 수집되지 않음
--   events_v2.penaltiesCheckedAt : 승부차기 점수를 원천에서 확인한 시각 (원천이 비어 있는 경기를 매번 다시 묻지 않으려고)
--   teams_v2.isCupOnly           : 컵 경기로만 들어온 팀 (한글 이름·선수단·순위가 없어 검색에서 뺀다)
--
-- 기본값 덕분에 기존 리그 경기와 팀은 그대로 동작한다. 코드 병합 전에 적용해야 한다.
-- 여러 번 실행해도 안전하다.

BEGIN;

ALTER TABLE public.events_v2
  ADD COLUMN IF NOT EXISTS "isListed" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "homePenalties" INTEGER,
  ADD COLUMN IF NOT EXISTS "awayPenalties" INTEGER,
  ADD COLUMN IF NOT EXISTS "penaltiesCheckedAt" TIMESTAMPTZ;

ALTER TABLE public.teams_v2
  ADD COLUMN IF NOT EXISTS "isCupOnly" BOOLEAN NOT NULL DEFAULT false;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- 검증: 적용 직후에는 둘 다 0 이어야 정상
-- select count(*) from public.events_v2 where not "isListed";
-- select count(*) from public.teams_v2 where "isCupOnly";
