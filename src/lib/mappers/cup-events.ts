// src/lib/mappers/cup-events.ts
// 컵대회 수집(scripts/sync/lib/cup-events.ts)의 판단과 변환. API·DB 호출이 없는 순수 함수만 둔다.
// tsx 가 불러오므로 값 import 는 상대 경로로 한다.
import type { Match, Team } from '../../types/domain';
import type { CupCompetition } from '../competitions';
import { kstDate } from '../dates';
import { getCurrentSeasonForFormat } from '../season';
import { mapTheSportsDBEventToDomain, mapTheSportsDBTeamToDomain, type TheSportsDBEvent } from './thesportsdb-mappers';

export interface TheSportsDBCupEvent extends TheSportsDBEvent {
  strHomeTeam?: string | null;
  strAwayTeam?: string | null;
  strHomeTeamBadge?: string | null;
  strAwayTeamBadge?: string | null;
}

export type SeasonQuery = { queryParam: string; dbValue: string };

/** 이번에 조회할 시즌. 저장값(dbValue)은 리그와 같이 시작 연도 */
export function cupSeasons(competition: Pick<CupCompetition, 'seasonQuery'>, now: Date = new Date()): SeasonQuery[] {
  const split = getCurrentSeasonForFormat('split', now);
  if (competition.seasonQuery === 'split') return [split];
  if (competition.seasonQuery === 'start-year') return [{ queryParam: split.dbValue, dbValue: split.dbValue }];

  const [year, month] = kstDate(now).split('-').map(Number);
  // 코리아컵은 해를 넘길 수 있어(2026 대회는 12월까지 16강만 있음) 상반기에는 작년 대회도 이어서 받는다
  return (month <= 6 ? [year, year - 1] : [year]).map((y) => ({ queryParam: String(y), dbValue: String(y) }));
}

/** 목록에 보일 경기인지: 유럽대항전은 모두, 나머지 컵은 지원 리그 팀이 나오는 경기만 */
export function isListedCupMatch(
  competition: Pick<CupCompetition, 'kind'>, homeTeamId: string, awayTeamId: string, trackedTeamIds: ReadonlySet<string>,
): boolean {
  return competition.kind === 'uefa' || trackedTeamIds.has(homeTeamId) || trackedTeamIds.has(awayTeamId);
}

// 승부차기 열은 일부러 뺀다. upsert 행에 키가 있으면 값이 undefined 여도 저장된 점수가 null 로 덮인다
export type CupMatchRow = Omit<Match, 'homePenalties' | 'awayPenalties' | 'isListed'> & { isListed: boolean };
export type CupTeamRow = Team & { isCupOnly: true };

/** API 응답 → 저장할 경기와 팀. 팀 ID·이름이 없는 경기는 외래 키 오류로 대회 전체가 실패하지 않게 건너뛴다 */
export function mapCupEvents(
  events: TheSportsDBCupEvent[], competition: CupCompetition, season: string, trackedTeamIds: ReadonlySet<string>,
): { matches: CupMatchRow[]; teams: CupTeamRow[]; skipped: string[] } {
  const matches = new Map<string, CupMatchRow>();
  const teams = new Map<string, CupTeamRow>();
  const skipped: string[] = [];

  for (const event of events) {
    const { idHomeTeam, idAwayTeam, strHomeTeam, strAwayTeam } = event;
    if (!idHomeTeam || !idAwayTeam || !strHomeTeam || !strAwayTeam || !event.dateEvent) {
      skipped.push(event.idEvent);
      continue;
    }
    for (const [idTeam, strTeam, badge] of [
      [idHomeTeam, strHomeTeam, event.strHomeTeamBadge], [idAwayTeam, strAwayTeam, event.strAwayTeamBadge],
    ] as const) {
      teams.set(idTeam, { ...mapTheSportsDBTeamToDomain({ idTeam, strTeam, strBadge: badge ?? undefined }), isCupOnly: true });
    }
    matches.set(event.idEvent, {
      ...mapTheSportsDBEventToDomain(event, { keepDecider: true }),
      leagueId: competition.id,
      season,
      isListed: isListedCupMatch(competition, idHomeTeam, idAwayTeam, trackedTeamIds),
    });
  }
  return { matches: [...matches.values()], teams: [...teams.values()], skipped };
}

/** 경기 상세 응답의 승부차기 점수. 비었거나 승자가 없는 값(동점)이면 null */
export function parsePenalties(
  event: { intHomeScoreExtra?: string | null; intAwayScoreExtra?: string | null } | null | undefined,
): { homePenalties: number; awayPenalties: number } | null {
  const parse = (value: string | null | undefined) => (value != null && /^\d+$/.test(String(value).trim()) ? Number(value) : null);
  const homePenalties = parse(event?.intHomeScoreExtra);
  const awayPenalties = parse(event?.intAwayScoreExtra);
  if (homePenalties === null || awayPenalties === null || homePenalties === awayPenalties) return null;
  return { homePenalties, awayPenalties };
}
