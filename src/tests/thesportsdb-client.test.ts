import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// scripts/ 는 tsconfig.app.json 범위 밖이라 정적 import 는 타입 검사에서 막힌다
const clientPath = '../../scripts/sync/lib/thesportsdb-client.ts';
const { TheSportsDBClient } = await import(/* @vite-ignore */ clientPath);

function respondWith(body: string) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status: 200 })));
}

describe('TheSportsDBClient', () => {
  const client = new TheSportsDBClient('test-key');

  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('시작 전 시즌의 빈 순위표 응답(0바이트)은 빈 목록으로 본다', async () => {
    respondWith('');
    await expect(client.getStandings('4689', '2027')).resolves.toEqual([]);
  });

  it('순위표가 있으면 그대로 돌려준다', async () => {
    respondWith('{"table":[{"idTeam":"1"}]}');
    await expect(client.getStandings('4689', '2026')).resolves.toEqual([{ idTeam: '1' }]);
  });

  it('잘린 순위표 응답은 실패로 남긴다', async () => {
    respondWith('{"table":[');
    await expect(client.getStandings('4689', '2026')).rejects.toThrow(SyntaxError);
  });

  it('일정·경기 조회의 빈 본문은 실패로 남긴다', async () => {
    respondWith('');
    await expect(client.getLeagueEvents('4689', '2026')).rejects.toThrow(SyntaxError);
    await expect(client.getEvent('1')).rejects.toThrow(SyntaxError);
  });
});
