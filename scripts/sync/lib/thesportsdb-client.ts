// scripts/sync/lib/thesportsdb-client.ts
import { fetchWithRetry } from './fetch-with-retry.js';
import type { TheSportsDBEvent, TheSportsDBStanding } from '../../../src/lib/mappers/thesportsdb-mappers.js';

// --- TheSportsDB API Client ---
export class TheSportsDBClient {
  private apiKey: string;
  
  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }
  
  private async fetch(url: string, allowEmptyBody = false): Promise<any> {
    console.log(`[TheSportsDB] 🔍 Fetching: ${url}`);
    const response = await fetchWithRetry('TheSportsDB', url, {
      // Use a browser-like User-Agent to avoid potential blocking on CI environments
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'application/json'
      }
    });
    
    const body = await response.text();
    const data = allowEmptyBody && body.trim() === '' ? null : JSON.parse(body);
    // Check if data is empty or null (API sometimes returns "" or null for empty results)
    if (!data) {
      console.warn(`[TheSportsDB] ⚠️  API returned empty/null response.`);
      return {}; 
    }
    
    console.log(`[TheSportsDB] ✅ Success: Received data.`);
    return data;
  }
  
  async getStandings(idLeague: string, season: string): Promise<TheSportsDBStanding[]> {
    const data = await this.fetch(
      `https://www.thesportsdb.com/api/v1/json/${this.apiKey}/lookuptable.php?l=${idLeague}&s=${season}`,
      true // 시작 전 시즌의 순위표는 200 에 0바이트로 온다
    );
    return data.table || [];
  }

  async getLeagueEvents(idLeague: string, season: string): Promise<TheSportsDBEvent[]> {
    const data = await this.fetch(
      `https://www.thesportsdb.com/api/v1/json/${this.apiKey}/eventsseason.php?id=${idLeague}&s=${season}`
    );
    return data.events || [];
  }

  /** 경기 한 건. 승부차기 점수는 시즌 목록에 없고 여기에만 있다 */
  async getEvent(idEvent: string): Promise<Record<string, string | null> | null> {
    const data = await this.fetch(
      `https://www.thesportsdb.com/api/v1/json/${this.apiKey}/lookupevent.php?id=${idEvent}`
    );
    return data.events?.[0] ?? null;
  }
}
