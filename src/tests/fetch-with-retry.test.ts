import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// scripts/ 는 tsconfig.app.json 범위 밖이라 정적 import 는 타입 검사에서 막힌다
const modulePath = '../../scripts/sync/lib/fetch-with-retry.ts';
const { fetchWithRetry } = await import(/* @vite-ignore */ modulePath);

describe('fetchWithRetry', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    fetchMock.mockReset();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('일시적인 접속 실패와 5xx 뒤에 성공하면 그 응답을 돌려주고, 요청 내용은 그대로 다시 보낸다', async () => {
    const init = { method: 'POST', body: '{"year":2027}' };
    fetchMock
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockResolvedValueOnce(new Response('ok'));
    const result = fetchWithRetry('test', 'https://example.com', init);
    await vi.runAllTimersAsync();
    expect(await (await result).text()).toBe('ok');
    expect(fetchMock.mock.calls).toEqual(Array(3).fill(['https://example.com', init]));
  });

  it('접속이 계속 실패하면 재시도 3번 뒤 실패한다', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    const result = expect(fetchWithRetry('test', 'https://example.com', {})).rejects.toThrow('fetch failed');
    await vi.runAllTimersAsync();
    await result;
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('404 는 재시도하지 않는다', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 404 }));
    await expect(fetchWithRetry('test', 'https://example.com', {})).rejects.toThrow('404');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
