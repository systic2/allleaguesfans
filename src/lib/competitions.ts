// src/lib/competitions.ts
// 컵대회·유럽대항전의 이름·주소·종류와 라운드 표시. DB 조회가 없는 순수 상수다.
// 순위표가 있는 7개 리그는 leagues.ts 에 그대로 둔다 (팀·선수 목록과 홈 순위가 그 목록을 쓴다).
// 수집 스크립트(tsx)도 불러오므로 '@/' 별칭 대신 상대 경로로 import 한다.
import { leagueIdForSlug, leagueNameKo, leagueSlugFor, supportedLeagueIds } from './leagues';

export type CupKind = 'uefa' | 'cup' | 'supercup' | 'asia';
/**
 * TheSportsDB 시즌 조회값
 * split: '2026-2027', start-year: 분할 시즌의 시작 연도 '2026', calendar: 달력 연도 (코리아컵)
 */
export type CupSeasonQuery = 'split' | 'start-year' | 'calendar';

export interface CupCompetition { id: string; slug: string; name: string; kind: CupKind; seasonQuery: CupSeasonQuery }

// 순서는 화면에 보이는 순서
export const CUP_COMPETITIONS: CupCompetition[] = [
  { id: '4480', slug: 'champions-league', name: '챔피언스리그', kind: 'uefa', seasonQuery: 'split' },
  { id: '4481', slug: 'europa-league', name: '유로파리그', kind: 'uefa', seasonQuery: 'split' },
  { id: '5071', slug: 'conference-league', name: '컨퍼런스리그', kind: 'uefa', seasonQuery: 'split' },
  { id: '4512', slug: 'uefa-super-cup', name: 'UEFA 슈퍼컵', kind: 'uefa', seasonQuery: 'start-year' },
  { id: '4482', slug: 'fa-cup', name: 'FA컵', kind: 'cup', seasonQuery: 'split' },
  { id: '4570', slug: 'efl-cup', name: 'EFL컵', kind: 'cup', seasonQuery: 'split' },
  { id: '4483', slug: 'copa-del-rey', name: '코파 델 레이', kind: 'cup', seasonQuery: 'split' },
  { id: '4506', slug: 'coppa-italia', name: '코파 이탈리아', kind: 'cup', seasonQuery: 'split' },
  { id: '4485', slug: 'dfb-pokal', name: 'DFB 포칼', kind: 'cup', seasonQuery: 'split' },
  { id: '4484', slug: 'coupe-de-france', name: '쿠프 드 프랑스', kind: 'cup', seasonQuery: 'split' },
  { id: '4571', slug: 'community-shield', name: '커뮤니티 실드', kind: 'supercup', seasonQuery: 'start-year' },
  { id: '4511', slug: 'supercopa-de-espana', name: '수페르코파 데 에스파냐', kind: 'supercup', seasonQuery: 'split' },
  { id: '4507', slug: 'supercoppa-italiana', name: '수페르코파 이탈리아나', kind: 'supercup', seasonQuery: 'start-year' },
  { id: '4903', slug: 'dfl-supercup', name: 'DFL 슈퍼컵', kind: 'supercup', seasonQuery: 'start-year' },
  { id: '4901', slug: 'trophee-des-champions', name: '트로페 데 샹피옹', kind: 'supercup', seasonQuery: 'start-year' },
  { id: '5635', slug: 'korea-cup', name: '코리아컵', kind: 'asia', seasonQuery: 'calendar' },
  { id: '4719', slug: 'afc-champions-league', name: 'AFC 챔피언스리그', kind: 'asia', seasonQuery: 'split' },
];

const CUP_BY_ID = new Map(CUP_COMPETITIONS.map((c) => [c.id, c]));

export function isCupCompetition(id: string): boolean {
  return CUP_BY_ID.has(id);
}

/** 경기 목록에 나오는 대회 ID (리그 메뉴 순서 → 컵 순서) */
export function listedCompetitionIds(): string[] {
  return [...supportedLeagueIds(), ...CUP_COMPETITIONS.map((c) => c.id)];
}

export function competitionSlug(id: string): string {
  return CUP_BY_ID.get(id)?.slug ?? leagueSlugFor(id);
}

export function competitionNameKo(id: string): string | null {
  return CUP_BY_ID.get(id)?.name ?? leagueNameKo(leagueSlugFor(id));
}

export function competitionIdForSlug(slug: string): string | null {
  return CUP_COMPETITIONS.find((c) => c.slug === slug)?.id ?? leagueIdForSlug(slug);
}

/** 대회 필터의 묶음 */
export function competitionGroups(): { label: string; ids: string[] }[] {
  const ofKind = (kind: CupKind) => CUP_COMPETITIONS.filter((c) => c.kind === kind).map((c) => c.id);
  return [
    { label: '리그', ids: supportedLeagueIds() },
    { label: '유럽대항전', ids: ofKind('uefa') },
    { label: '국내 컵', ids: ofKind('cup') },
    { label: '슈퍼컵', ids: ofKind('supercup') },
    { label: '한국·아시아', ids: ofKind('asia') },
  ];
}

// TheSportsDB intRound 의 특수 값
const KNOCKOUT_ROUNDS: Record<string, string> = { '200': '결승', '150': '준결승', '125': '8강', '16': '16강' };
// '32'·'64' 는 대회마다 뜻이 달라, 경기 수가 32강(16경기)·64강(32경기)과 맞는 대회에서만 쓴다
const ROUND_OF_32_IDS = new Set(['4482', '4485', '4484', '4570', '4483']);
const ROUND_OF_64_IDS = new Set(['4482', '4485', '4484']);
const KOREA_CUP_ID = '5635';
const LEAGUE_PHASE_IDS = new Set(['4480', '4481', '5071']);

/** 화면에 보일 라운드 이름. 뜻을 확인하지 못한 값은 null (추측해서 보이지 않는다) */
export function roundLabel(competitionId: string, round: string | null | undefined, date: string | null | undefined): string | null {
  if (!round) return null;
  if (!CUP_BY_ID.has(competitionId)) return round === '0' ? null : `${round}라운드`;
  if (LEAGUE_PHASE_IDS.has(competitionId)) {
    // 예선(7~8월)과 리그 페이즈(9~1월)가 같은 라운드 번호를 쓰므로 달로 구분한다
    const month = Number(date?.slice(5, 7));
    if (month === 7 || month === 8) return '예선';
    if ((month >= 9 || month === 1) && /^[1-8]$/.test(round)) return `리그 페이즈 ${round}차전`;
  }
  if (round === '32' && ROUND_OF_32_IDS.has(competitionId)) return '32강';
  if (round === '64' && ROUND_OF_64_IDS.has(competitionId)) return '64강';
  // 유럽대항전·슈퍼컵·AFC 의 녹아웃 값은 아직 실제 데이터로 확인하지 못했다
  const isVerified = CUP_BY_ID.get(competitionId)!.kind === 'cup' || competitionId === KOREA_CUP_ID;
  return isVerified ? KNOCKOUT_ROUNDS[round] ?? null : null;
}

/** 여러 대회가 섞인 목록의 대회 표시: 리그는 이름만, 컵은 'FA컵 · 64강' */
export function competitionLabel(match: { leagueId: string; round?: string | null; date?: string | null }): string | null {
  const id = String(match.leagueId);
  const name = competitionNameKo(id);
  const round = isCupCompetition(id) ? roundLabel(id, match.round, match.date) : null;
  return [name, round].filter(Boolean).join(' · ') || null;
}
