import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.unmock('@/lib/thesportsdb-api');

import { supabase } from '@/lib/supabaseClient';
import {
  fetchAllUpcomingFixtures,
  fetchLeagueUpcomingFixtures,
  fetchTeamPreviousFixtures,
  fetchTeamUpcomingFixtures,
} from '@/lib/thesportsdb-api';

// Helper to create a mock chain for Supabase methods
const createMockSupabaseChain = (mockData: any, mockError: any = null) => {
  const mockChain: any = {};
  
  // Chainable methods
  mockChain.select = vi.fn(() => mockChain);
  mockChain.eq = vi.fn(() => mockChain); // We want to spy on this
  mockChain.or = vi.fn(() => mockChain);
  mockChain.in = vi.fn(() => mockChain);
  mockChain.gte = vi.fn(() => mockChain);
  mockChain.lt = vi.fn(() => mockChain);
  mockChain.order = vi.fn(() => mockChain);
  mockChain.limit = vi.fn(() => mockChain);

  // Terminal methods
  mockChain.then = vi.fn((callback) => callback({ data: mockData, error: mockError }));
  
  return mockChain;
};

// Mock Supabase client
vi.mock('@/lib/supabaseClient', () => ({
  supabase: {
    from: vi.fn(), 
  },
}));

describe('TheSportsDB API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['all fixtures', () => fetchAllUpcomingFixtures()],
    ['league fixtures', () => fetchLeagueUpcomingFixtures('4689')],
    ['team fixtures', () => fetchTeamUpcomingFixtures('team-1')],
  ])('uses the KST midnight cutoff for %s', async (_label, fetchFixtures) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-21T16:00:00.000Z'));
    const mockChain = createMockSupabaseChain([{
      id: 'fixture-1',
      round: '1',
      date: '2026-11-22T10:00:00.000Z',
    }]);
    (supabase.from as any).mockReturnValue(mockChain);

    await fetchFixtures();

    expect(mockChain.gte).toHaveBeenCalledWith('date', '2026-11-21T15:00:00.000Z');
  });

  describe('fetchAllUpcomingFixtures', () => {
    it('should fetch upcoming fixtures only from listed competitions and visible rows', async () => {
      const mockData = [
        {
          id: '1001',
          date: '2025-12-25T15:00:00Z',
          status: 'SCHEDULED',
          leagueId: '4328', // EPL
          homeTeam: { id: '1', name: 'Arsenal' },
          awayTeam: { id: '2', name: 'Chelsea' }
        },
        {
          id: '1002',
          date: '2025-12-26T12:00:00Z',
          status: 'SCHEDULED',
          leagueId: '4689', // K League 1
          homeTeam: { id: '3', name: 'FC Seoul' },
          awayTeam: { id: '4', name: 'Suwon FC' }
        }
      ];

      const mockChain = createMockSupabaseChain(mockData);
      (supabase.from as any).mockReturnValue(mockChain);

      const limit = 5;
      const result = await fetchAllUpcomingFixtures(limit);

      // 1. Verify correct table is queried
      expect(supabase.from).toHaveBeenCalledWith('events_v2');

      // 2. Verify return data mapping
      expect(result).toHaveLength(2);
      expect(result[0].homeTeam?.name).toBe('Arsenal');
      
      // 3. Keep stored-but-hidden domestic cup ties out of the combined list
      expect(mockChain.in).toHaveBeenCalledWith('leagueId', [
        '4689', '4822', '4328', '4335', '4332', '4331', '4334',
        '4480', '4481', '5071', '4512', '4482', '4570', '4483', '4506', '4485',
        '4484', '4571', '4511', '4507', '4903', '4901', '5635', '4719',
      ]);
      expect(mockChain.eq).toHaveBeenCalledWith('isListed', true);

      // 4. Verify other necessary filters
      expect(mockChain.in).toHaveBeenCalledWith('status', ['SCHEDULED', 'POSTPONED', 'IN_PLAY', 'LIVE', '1H', '2H', 'HT', 'ET', 'BT', 'P', 'SUSP', 'INT']);
      expect(mockChain.gte).toHaveBeenCalledWith('date', expect.any(String)); // >= today
      expect(mockChain.limit).toHaveBeenCalledWith(limit);
    });

    it('should return empty array on error', async () => {
      const mockChain = createMockSupabaseChain(null, { message: 'DB Error' });
      (supabase.from as any).mockReturnValue(mockChain);

      const result = await fetchAllUpcomingFixtures();
      
      expect(result).toEqual([]);
    });
  });

  describe('fetchTeamPreviousFixtures', () => {
    it('includes every finished status used by cup deciders', async () => {
      const mockChain = createMockSupabaseChain([]);
      (supabase.from as any).mockReturnValue(mockChain);

      await fetchTeamPreviousFixtures('team-1');

      expect(mockChain.in).toHaveBeenCalledWith('status', ['FINISHED', 'FT', 'AET', 'PEN']);
      expect(mockChain.eq).not.toHaveBeenCalledWith('status', 'FINISHED');
    });

    it.each([
      ['fetchTeamUpcomingFixtures', fetchTeamUpcomingFixtures],
      ['fetchTeamPreviousFixtures', fetchTeamPreviousFixtures],
    ])('%s leaves out hidden lower-division cup ties', async (_name, fetchFixtures) => {
      const mockChain = createMockSupabaseChain([]);
      (supabase.from as any).mockReturnValue(mockChain);

      await fetchFixtures('team-1');

      expect(mockChain.eq).toHaveBeenCalledWith('isListed', true);
    });
  });
});
