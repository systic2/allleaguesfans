// scripts/sync/lib/db.ts
import { supa } from './supabase.js';

// 같은 키가 한 번의 upsert 에 두 번 들어가면 Postgres 가 21000 으로 전체를 거부하므로 마지막 값만 남긴다.
export function dedupeBy<T>(rows: T[], key: (row: T) => string): T[] {
  return [...new Map(rows.map(row => [key(row), row])).values()];
}

// 이번 API 응답에 없는 행(리그·시즌 범위)만 지운다.
// 응답이 일부만 온 경우 대량 삭제를 막기 위해, 지울 행이 기존의 20%를 넘으면 건너뛴다.
// alwaysAllow 는 비율과 상관없이 지워도 되는 행 수 (경기가 몇 건뿐인 슈퍼컵용).
export async function deleteStaleRows(
  table: string, keyColumn: string, leagueId: string, season: string, keepKeys: string[], label: string,
  alwaysAllow = 0
): Promise<boolean> {
  const { data: existing, error: selectError } = await supa
    .from(table).select(keyColumn).eq('leagueId', leagueId).eq('season', season);
  if (selectError) {
    console.error(`[DB] ❌ Failed to list existing ${table} rows for ${label}:`, selectError);
    return false;
  }

  const keep = new Set(keepKeys);
  const stale = (existing as unknown as Record<string, string>[]).map(row => String(row[keyColumn])).filter(key => !keep.has(key));
  if (stale.length === 0) return true;

  if (stale.length > alwaysAllow && stale.length > existing!.length * 0.2) {
    console.warn(`[DB] ⚠️  Skipping stale cleanup for ${label}: ${stale.length}/${existing!.length} ${table} rows missing from API response (possible partial response).`);
    return true;
  }

  for (let i = 0; i < stale.length; i += 200) {
    const { error } = await supa.from(table).delete()
      .eq('leagueId', leagueId).eq('season', season).in(keyColumn, stale.slice(i, i + 200));
    if (error) {
      console.error(`[DB] ❌ Stale ${table} cleanup failed for ${label}:`, error);
      return false;
    }
  }
  console.log(`[DB] 🧹 Removed ${stale.length} stale ${table} rows for ${label}.`);
  return true;
}
