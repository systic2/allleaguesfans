// scripts/sync/lib/cup-events.ts
// 컵대회·유럽대항전 일정 → events_v2 (팀은 teams_v2). 판단과 변환은 src/lib/mappers/cup-events.ts 에 있다.
import { supa } from './supabase.js';
import { deleteStaleRows } from './db.js';
import type { TheSportsDBClient } from './thesportsdb-client.js';
import { CUP_COMPETITIONS, type CupCompetition } from '../../../src/lib/competitions.js';
import { seasonFormatFor, supportedLeagueIds } from '../../../src/lib/leagues.js';
import { getCurrentSeasonForFormat } from '../../../src/lib/season.js';
import { cupSeasons, mapCupEvents, parsePenalties, type SeasonQuery } from '../../../src/lib/mappers/cup-events.js';

const MAX_PENALTY_LOOKUPS = 40;
const PENALTY_RECHECK_DAYS = 7;
const REQUEST_DELAY_MS = 1000;

const pause = () => new Promise(resolve => setTimeout(resolve, REQUEST_DELAY_MS));

/**
 * 지원 리그의 이번 시즌 팀. 새 시즌 순위표가 아직 없는 리그는 직전 시즌 팀을 쓴다.
 * 팀을 못 찾으면 그 리그의 컵 경기가 모두 숨겨지므로 예외로 단계를 실패시킨다.
 */
async function fetchTrackedTeamIds(): Promise<Set<string>> {
  const ids = new Set<string>();
  for (const leagueId of supportedLeagueIds()) {
    const current = Number(getCurrentSeasonForFormat(seasonFormatFor(leagueId)).dbValue);
    let teamIds: string[] = [];
    for (const season of [current, current - 1]) {
      const { data, error } = await supa.from('standings_v2').select('teamId')
        .eq('leagueId', leagueId).eq('season', String(season));
      if (error) throw new Error(`standings_v2 read failed for league ${leagueId}: ${error.message}`);
      teamIds = (data ?? []).map(row => String(row.teamId));
      if (teamIds.length > 0) break;
    }
    if (teamIds.length === 0) throw new Error(`No teams found in standings_v2 for league ${leagueId}`);
    teamIds.forEach(id => ids.add(id));
  }
  return ids;
}

async function syncCompetition(
  client: TheSportsDBClient, competition: CupCompetition, season: SeasonQuery, trackedTeamIds: Set<string>,
): Promise<boolean> {
  const label = `${competition.name} ${season.queryParam}`;
  const events = await client.getLeagueEvents(competition.id, season.queryParam);
  if (events.length === 0) {
    console.log(`🟡 No events found for ${label}. Skipping.`);
    return true;
  }

  const { matches, teams, skipped } = mapCupEvents(events, competition, season.dbValue, trackedTeamIds);
  if (skipped.length > 0) console.warn(`⚠️  ${label}: skipped ${skipped.length} events without team or date: ${skipped.join(', ')}`);
  if (matches.length === 0) return true;

  // 경기의 팀 ID 는 외래 키라 팀을 먼저 넣는다. 이미 있는 팀(한글 이름·엠블럼)은 건드리지 않는다
  const { error: teamsError } = await supa.from('teams_v2').upsert(teams, { onConflict: 'id', ignoreDuplicates: true });
  if (teamsError) {
    console.error(`[DB] ❌ Team insert failed for ${label}:`, teamsError);
    return false;
  }

  const { error: eventsError } = await supa.from('events_v2').upsert(matches, { onConflict: 'id' });
  if (eventsError) {
    console.error(`[DB] ❌ Event upsert failed for ${label}:`, eventsError);
    return false;
  }
  console.log(`[DB] ✅ ${label}: ${matches.length} events (${matches.filter(m => m.isListed).length} listed).`);

  // 건너뛴 경기도 응답에는 있었으므로 지우지 않는다
  return deleteStaleRows('events_v2', 'id', competition.id, season.dbValue, [...matches.map(m => m.id), ...skipped], label, 2);
}

/**
 * 승부차기 점수를 채운다. 원천이 비어 있는 경기가 많아, 한 번 확인한 경기는 최근 7일 안의 것만 다시 묻는다.
 * 점수는 보조 정보라 실패해도 경고만 한다.
 */
async function syncPenalties(client: TheSportsDBClient): Promise<void> {
  const recheckFrom = new Date(Date.now() - PENALTY_RECHECK_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supa.from('events_v2').select('id')
    .in('leagueId', CUP_COMPETITIONS.map(c => c.id)).eq('isListed', true).eq('status', 'PEN').is('homePenalties', null)
    .or(`penaltiesCheckedAt.is.null,date.gte.${recheckFrom}`)
    .order('date', { ascending: false }).limit(MAX_PENALTY_LOOKUPS);
  if (error) {
    console.warn('[DB] ⚠️  Failed to list matches without penalty scores:', error.message);
    return;
  }

  let filled = 0;
  for (const { id } of data ?? []) {
    try {
      const penalties = parsePenalties(await client.getEvent(String(id)));
      const { error: updateError } = await supa.from('events_v2')
        .update({ ...penalties, penaltiesCheckedAt: new Date().toISOString() }).eq('id', id);
      if (updateError) throw new Error(updateError.message);
      if (penalties) filled++;
    } catch (lookupError) {
      console.warn(`⚠️  Penalty lookup failed for event ${id}:`, lookupError instanceof Error ? lookupError.message : lookupError);
    }
    await pause();
  }
  console.log(`[DB] ✅ Penalty scores filled: ${filled}/${data?.length ?? 0} checked.`);
}

/** 한 대회가 실패해도 나머지는 계속한다. 하나라도 실패하면 false */
export async function syncCupEvents(client: TheSportsDBClient): Promise<boolean> {
  console.log('\n🚀 Starting Cup Events Sync...');
  const trackedTeamIds = await fetchTrackedTeamIds();
  let ok = true;

  for (const competition of CUP_COMPETITIONS) {
    for (const season of cupSeasons(competition)) {
      try {
        if (!await syncCompetition(client, competition, season, trackedTeamIds)) ok = false;
      } catch (error) {
        console.error(`❌ Cup sync failed for ${competition.name} ${season.queryParam}:`, error);
        ok = false;
      }
      await pause();
    }
  }

  await syncPenalties(client);
  return ok;
}
