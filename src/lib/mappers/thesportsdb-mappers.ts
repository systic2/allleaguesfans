// src/lib/mappers/thesportsdb-mappers.ts

import type { Standing, Match, Team } from '@/types/domain';
import { kstDate } from '../dates';

// This interface is based on the structure from TheSportsDB API
// and is co-located here for mapping purposes.
export interface TheSportsDBStanding {
  idStanding: string;
  intRank: string;
  idTeam: string;
  strTeam: string;
  strBadge: string;
  idLeague: string;
  strLeague: string;
  strSeason: string;
  strForm: string;
  strDescription: string;
  intPlayed: string;
  intWin: string;
  intLoss: string;
  intDraw: string;
  intGoalsFor: string;
  intGoalsAgainst: string;
  intGoalDifference: string;
  intPoints: string;
  dateUpdated?: string;
}

/**
 * Maps a raw standing object from TheSportsDB API to our standardized domain model.
 * This acts as an Anti-Corruption Layer (ACL) to protect our application
 * from changes in the external API schema.
 *
 * @param rawStanding The raw standing object from TheSportsDB.
 * @returns A standardized `Standing` object.
 */
export function mapTheSportsDBStandingToDomain(rawStanding: TheSportsDBStanding): Standing {
  // 비었거나 숫자가 아닌 값은 0 이 아니라 null (수집되지 않은 값)
  const parseCount = (value: string | undefined | null): number | null => {
    if (value === undefined || value === null || value.trim() === '') return null;
    const parsed = parseInt(value, 10);
    return isNaN(parsed) ? null : parsed;
  };

  return {
    leagueId: rawStanding.idLeague,
    teamId: rawStanding.idTeam,
    season: rawStanding.strSeason || kstDate().slice(0, 4),
    rank: parseCount(rawStanding.intRank) ?? 0,
    teamName: rawStanding.strTeam,
    teamBadgeUrl: rawStanding.strBadge,
    gamesPlayed: parseCount(rawStanding.intPlayed),
    wins: parseCount(rawStanding.intWin),
    draws: parseCount(rawStanding.intDraw),
    losses: parseCount(rawStanding.intLoss),
    points: parseCount(rawStanding.intPoints),
    goalsFor: parseCount(rawStanding.intGoalsFor),
    goalsAgainst: parseCount(rawStanding.intGoalsAgainst),
    goalDifference: parseCount(rawStanding.intGoalDifference),
    form: rawStanding.strForm || undefined,
    description: rawStanding.strDescription || undefined,
    // 원천 갱신 시각만 담는다. 수집 시각은 sync_runs 에 남는다
    lastUpdated: rawStanding.dateUpdated || null,
  };
}

// --- Event / Match Mapping ---

// This interface is based on the structure from TheSportsDB eventsseason.php API
export interface TheSportsDBEvent {
  idEvent: string;
  strEvent: string;
  idLeague: string;
  strSeason: string;
  intRound?: string;
  dateEvent: string;
  strTime?: string;
  strStatus?: string;
  idHomeTeam?: string;
  idAwayTeam?: string;
  intHomeScore?: string;
  intAwayScore?: string;
  strVenue?: string;
}

/**
 * Maps a raw event object from TheSportsDB API to our standardized `Match` domain model.
 * @param rawEvent The raw event object from TheSportsDB.
 * @param options.keepDecider 연장(AET)·승부차기(PEN) 종료를 FINISHED 로 합치지 않고 남긴다 (컵 경기용)
 * @returns A standardized `Match` object.
 */
export function mapTheSportsDBEventToDomain(rawEvent: TheSportsDBEvent, options: { keepDecider?: boolean } = {}): Match {
  const safeParseInt = (value: string | undefined | null): number | undefined => {
    if (value === undefined || value === null || value.trim() === '') {
      return undefined;
    }
    const parsed = parseInt(value, 10);
    return isNaN(parsed) ? undefined : parsed;
  };

  const toDomainStatus = (status: string | undefined): Match['status'] => {
    if (!status) return 'UNKNOWN';
    
    if (options.keepDecider && (status === 'AET' || status === 'PEN')) return status;

    // Normalize status mapping
    if (['Match Finished', 'FT', 'AET', 'PEN'].includes(status)) return 'FINISHED';
    if (['Not Started', 'Time To Be Defined', 'TBD', 'NS'].includes(status)) return 'SCHEDULED';
    if (['Postponed', 'PST'].includes(status)) return 'POSTPONED';
    if (['Cancelled', 'CANC', 'ABD'].includes(status)) return 'CANCELED';
    
    // Pass-through for detailed live statuses supported by our domain model
    // Ensure these match the Match['status'] union type in domain.ts
    const liveStatuses = ['1H', '2H', 'HT', 'ET', 'BT', 'P', 'SUSP', 'INT', 'LIVE', 'IN_PLAY'];
    if (liveStatuses.includes(status)) {
        return status as Match['status'];
    }

    return 'UNKNOWN';
  };
  
  // TheSportsDB often provides just a date and a separate time.
  // We combine them into a single ISO 8601 string.
  const createISOString = (date: string, time: string | undefined): string => {
    if (!date) return new Date().toISOString(); // Fallback
    const timePart = time || '00:00:00';
    // Assume UTC if no timezone info is provided.
    // The 'Z' is crucial for creating a correct UTC date.
    return `${date}T${timePart}Z`;
  };

  return {
    id: rawEvent.idEvent,
    leagueId: rawEvent.idLeague,
    season: rawEvent.strSeason,
    round: rawEvent.intRound || undefined,
    date: createISOString(rawEvent.dateEvent, rawEvent.strTime),
    status: toDomainStatus(rawEvent.strStatus),
    homeTeamId: rawEvent.idHomeTeam || '0',
    awayTeamId: rawEvent.idAwayTeam || '0',
    homeScore: safeParseInt(rawEvent.intHomeScore),
    awayScore: safeParseInt(rawEvent.intAwayScore),
    venueName: rawEvent.strVenue || undefined,
        sourceIds: {
          thesportsdb: rawEvent.idEvent,
        },
      };
    }
    
    // --- Team Mapping ---
    
    // This interface is based on the structure from TheSportsDB API
    export interface TheSportsDBTeam {
      idTeam: string;
      strTeam: string;
      strBadge?: string;
      // Add other fields as needed for mapping
    }
    
    /**
     * Maps a raw team object from TheSportsDB API to our standardized `Team` domain model.
     * @param rawTeam The raw team object from TheSportsDB.
     * @returns A standardized `Team` object.
     */
    export function mapTheSportsDBTeamToDomain(rawTeam: TheSportsDBTeam): Team {
      return {
        id: rawTeam.idTeam,
        name: rawTeam.strTeam,
        badgeUrl: rawTeam.strBadge || undefined,
        sourceIds: {
          thesportsdb: rawTeam.idTeam,
        },
      };
    }
    