import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CUP_COMPETITIONS,
  competitionGroups,
  listedCompetitionIds,
  roundLabel,
  type CupCompetition,
  type CupSeasonQuery,
} from '@/lib/competitions';
import { supportedLeagueIds } from '@/lib/leagues';
import {
  cupSeasons,
  isListedCupMatch,
  mapCupEvents,
  parsePenalties,
  type TheSportsDBCupEvent,
} from '@/lib/mappers/cup-events';
import { mapTheSportsDBEventToDomain } from '@/lib/mappers/thesportsdb-mappers';
import { penaltyText } from '@/lib/match-status';

const LEAGUE_IDS = ['4689', '4822', '4328', '4335', '4332', '4331', '4334'];
const CUP_IDS = [
  '4480', '4481', '5071', '4512', '4482', '4570', '4483', '4506', '4485',
  '4484', '4571', '4511', '4507', '4903', '4901', '5635', '4719',
];

function competition(overrides: Partial<CupCompetition> = {}): CupCompetition {
  return {
    id: '4482',
    slug: 'test-cup',
    name: '테스트 컵',
    kind: 'cup',
    seasonQuery: 'split',
    ...overrides,
  };
}

function rawEvent(overrides: Partial<TheSportsDBCupEvent> = {}): TheSportsDBCupEvent {
  return {
    idEvent: 'event-1',
    strEvent: 'Home FC vs Away FC',
    idLeague: '4482',
    strSeason: '2026-2027',
    intRound: '64',
    dateEvent: '2027-01-09',
    strTime: '12:00:00',
    strStatus: 'PEN',
    idHomeTeam: 'home-1',
    idAwayTeam: 'away-1',
    strHomeTeam: 'Home FC',
    strAwayTeam: 'Away FC',
    strHomeTeamBadge: 'home.png',
    strAwayTeamBadge: 'away.png',
    intHomeScore: '2',
    intAwayScore: '2',
    strVenue: 'Cup Ground',
    ...overrides,
  };
}

describe('cup competition registry', () => {
  it('keeps 17 uniquely addressable cups separate from the seven supported leagues', () => {
    expect(CUP_COMPETITIONS).toHaveLength(17);
    expect(CUP_COMPETITIONS.map(({ id }) => id)).toEqual(CUP_IDS);
    expect(new Set(CUP_COMPETITIONS.map(({ id }) => id)).size).toBe(17);
    expect(new Set(CUP_COMPETITIONS.map(({ slug }) => slug)).size).toBe(17);
    expect(CUP_COMPETITIONS.every(({ name, slug }) => name.length > 0 && slug.length > 0)).toBe(true);
    expect(supportedLeagueIds()).toEqual(LEAGUE_IDS);
    expect(CUP_IDS.filter((id) => supportedLeagueIds().includes(id))).toEqual([]);
    expect(listedCompetitionIds()).toEqual([...LEAGUE_IDS, ...CUP_IDS]);
  });

  it('exposes every competition exactly once in the five display groups', () => {
    const groups = competitionGroups();
    expect(groups.map(({ label }) => label)).toEqual(['리그', '유럽대항전', '국내 컵', '슈퍼컵', '한국·아시아']);
    expect(groups.flatMap(({ ids }) => ids)).toEqual(listedCompetitionIds());
  });

  it.each([
    ['a league round', '4328', '12', '2026-10-01', '12라운드'],
    ['a league zero round', '4328', '0', '2026-10-01', null],
    ['the FA Cup final', '4482', '200', '2027-05-01', '결승'],
    ['the Korea Cup semi-final', '5635', '150', '2026-10-01', '준결승'],
    ['a domestic quarter-final', '4483', '125', '2027-02-01', '8강'],
    ['a domestic round of 16', '4506', '16', '2027-01-01', '16강'],
    ['an FA Cup round of 32', '4482', '32', '2027-01-01', '32강'],
    ['an EFL Cup round of 32', '4570', '32', '2026-10-01', '32강'],
    ['an FA Cup round of 64', '4482', '64', '2027-01-01', '64강'],
    ['a DFB Pokal round of 64', '4485', '64', '2026-08-01', '64강'],
    ['July UEFA qualifying', '4480', '1', '2026-07-07', '예선'],
    ['August UEFA qualifying', '4481', '3', '2026-08-27', '예선'],
    ['September league phase', '5071', '1', '2026-09-17', '리그 페이즈 1차전'],
    ['January league phase', '4480', '8', '2027-01-27', '리그 페이즈 8차전'],
  ])('labels %s only when the round code is verified', (_case, id, round, date, expected) => {
    expect(roundLabel(id, round, date)).toBe(expected);
  });

  it('hides ambiguous and out-of-scope cup round codes', () => {
    const cases: Array<[string, string, string]> = [
      ['4506', '64', '2026-08-01'], // Coppa Italia 64 does not mean a 64-team round
      ['4570', '64', '2026-08-01'], // EFL Cup 64 is unverified
      ['4483', '128', '2026-10-01'],
      ['4480', '1', '2027-02-01'], // outside qualifying and league phase
      ['4480', '16', '2027-03-01'], // UEFA knockout codes are not verified yet
      ['4512', '200', '2026-08-01'], // super-cup round codes are not verified
      ['4719', '16', '2027-03-01'], // AFC round codes are not verified
    ];

    for (const [id, round, date] of cases) expect.soft(roundLabel(id, round, date)).toBeNull();
  });
});

describe('cup season queries', () => {
  const cases: Array<{
    label: string;
    at: string;
    expected: Record<CupSeasonQuery, ReturnType<typeof cupSeasons>>;
  }> = [
    {
      label: 'just before January 1 KST',
      at: '2025-12-31T14:59:59.999Z',
      expected: {
        split: [{ queryParam: '2025-2026', dbValue: '2025' }],
        'start-year': [{ queryParam: '2025', dbValue: '2025' }],
        calendar: [{ queryParam: '2025', dbValue: '2025' }],
      },
    },
    {
      label: 'at January 1 KST',
      at: '2025-12-31T15:00:00.000Z',
      expected: {
        split: [{ queryParam: '2025-2026', dbValue: '2025' }],
        'start-year': [{ queryParam: '2025', dbValue: '2025' }],
        calendar: [
          { queryParam: '2026', dbValue: '2026' },
          { queryParam: '2025', dbValue: '2025' },
        ],
      },
    },
    {
      label: 'just before July 1 KST',
      at: '2026-06-30T14:59:59.999Z',
      expected: {
        split: [{ queryParam: '2025-2026', dbValue: '2025' }],
        'start-year': [{ queryParam: '2025', dbValue: '2025' }],
        calendar: [
          { queryParam: '2026', dbValue: '2026' },
          { queryParam: '2025', dbValue: '2025' },
        ],
      },
    },
    {
      label: 'at July 1 KST',
      at: '2026-06-30T15:00:00.000Z',
      expected: {
        split: [{ queryParam: '2026-2027', dbValue: '2026' }],
        'start-year': [{ queryParam: '2026', dbValue: '2026' }],
        calendar: [{ queryParam: '2026', dbValue: '2026' }],
      },
    },
  ];

  it.each(cases)('calculates all three season query kinds $label', ({ at, expected }) => {
    for (const seasonQuery of ['split', 'start-year', 'calendar'] as const) {
      expect(cupSeasons({ seasonQuery }, new Date(at))).toEqual(expected[seasonQuery]);
    }
  });
});

describe('cup event mapping', () => {
  it.each([
    ['uefa', false, true],
    ['cup', false, false],
    ['supercup', false, false],
    ['asia', false, false],
    ['cup', true, true],
    ['supercup', true, true],
    ['asia', true, true],
  ] as const)('applies the %s listing rule when a tracked team is %s', (kind, tracked, expected) => {
    const trackedTeams = new Set(tracked ? ['home-1'] : []);
    const mapped = mapCupEvents([rawEvent()], competition({ kind }), '2026', trackedTeams);
    expect(mapped.matches[0].isListed).toBe(expected);
    expect(isListedCupMatch({ kind }, 'home-1', 'away-1', trackedTeams)).toBe(expected);
  });

  it('lists an Asia match involving a tracked K League 2 team and stores the requested season', () => {
    const mapped = mapCupEvents(
      [rawEvent({ idLeague: '4719', idAwayTeam: 'kleague-2-team' })],
      competition({ id: '4719', kind: 'asia' }),
      '2026',
      new Set(['kleague-2-team']),
    );

    expect(mapped.matches).toHaveLength(1);
    expect(mapped.matches[0]).toMatchObject({ leagueId: '4719', season: '2026', status: 'PEN', isListed: true });
  });

  it('skips incomplete events, deduplicates matches and teams, and never writes penalty columns', () => {
    const mapped = mapCupEvents([
      rawEvent(),
      rawEvent({ intHomeScore: '3' }),
      rawEvent({ idEvent: 'event-2', idHomeTeam: undefined }),
      rawEvent({ idEvent: 'event-3', strAwayTeam: null }),
    ], competition(), '2026', new Set(['home-1']));

    expect(mapped.matches).toHaveLength(1);
    expect(mapped.matches[0].homeScore).toBe(3);
    expect(mapped.teams.map(({ id }) => id)).toEqual(['home-1', 'away-1']);
    expect(mapped.teams.every(({ isCupOnly }) => isCupOnly)).toBe(true);
    expect(mapped.skipped).toEqual(['event-2', 'event-3']);
    expect(mapped.matches[0]).not.toHaveProperty('homePenalties');
    expect(mapped.matches[0]).not.toHaveProperty('awayPenalties');
  });
});

describe('penalty score handling', () => {
  it('parses a decisive non-negative penalty score', () => {
    expect(parsePenalties({ intHomeScoreExtra: ' 0 ', intAwayScoreExtra: '3' })).toEqual({
      homePenalties: 0,
      awayPenalties: 3,
    });
  });

  it.each([
    ['an empty value', { intHomeScoreExtra: '', intAwayScoreExtra: '3' }],
    ['equal scores', { intHomeScoreExtra: '4', intAwayScoreExtra: '4' }],
    ['a non-numeric score', { intHomeScoreExtra: 'four', intAwayScoreExtra: '3' }],
    ['a partially numeric score', { intHomeScoreExtra: '4x', intAwayScoreExtra: '3' }],
    ['no event', null],
  ])('rejects %s', (_case, event) => {
    expect(parsePenalties(event)).toBeNull();
  });

  it('formats penalty text only for a PEN result with both scores', () => {
    expect(penaltyText({ status: 'PEN', homePenalties: 1, awayPenalties: 2 })).toBe('승부차기 1-2');
    expect(penaltyText({ status: 'PEN', homePenalties: 0, awayPenalties: 3 })).toBe('승부차기 0-3');
    expect(penaltyText({ status: 'PEN', homePenalties: null, awayPenalties: 2 })).toBeNull();
    expect(penaltyText({ status: 'AET', homePenalties: 1, awayPenalties: 2 })).toBeNull();
  });
});

describe('TheSportsDB event deciders', () => {
  it.each(['AET', 'PEN'] as const)('normalizes %s by default and preserves it only on request', (status) => {
    const event = rawEvent({ strStatus: status });
    expect(mapTheSportsDBEventToDomain(event).status).toBe('FINISHED');
    expect(mapTheSportsDBEventToDomain(event, { keepDecider: true }).status).toBe(status);
  });
});

describe('sync-safe source imports', () => {
  const sourceFiles = [
    '../lib/competitions.ts',
    '../lib/leagues.ts',
    '../lib/season.ts',
    '../lib/dates.ts',
    '../lib/mappers/cup-events.ts',
    '../lib/mappers/thesportsdb-mappers.ts',
    '../lib/mappers/sync-run.ts',
  ];

  it.each(sourceFiles)('%s has no non-type import through the Vite-only @ alias', (relativePath) => {
    const source = readFileSync(new URL(relativePath, import.meta.url), 'utf8');
    const importStatements = source.match(/^\s*import\s+[\s\S]*?;(?=\s*(?:\n|$))/gm) ?? [];
    const aliasImports = importStatements.filter((statement) => /["']@\//.test(statement));
    const nonTypeAliasImports = aliasImports.filter((statement) => !/^\s*import\s+type\b/.test(statement));

    expect(nonTypeAliasImports).toEqual([]);
  });

  // 타입 검사와 Vitest 는 scripts/ 를 보지 않으므로, 수집과 같은 tsx 로 직접 불러와 본다 (DB·API 호출 없음)
  it('loads the cup sync step and the API client with tsx', () => {
    const output = execFileSync(
      'node_modules/.bin/tsx',
      ['-e', "Promise.all([import('./scripts/sync/lib/cup-events.ts'), import('./scripts/sync/lib/thesportsdb-client.ts')]).then(([a, b]) => console.log(typeof a.syncCupEvents, typeof b.TheSportsDBClient))"],
      { encoding: 'utf8', env: { ...process.env, SUPABASE_URL: 'http://localhost', SUPABASE_SERVICE_ROLE: 'test' } },
    );
    expect(output.trim().split('\n').at(-1)).toBe('function function');
  }, 30_000);
});
