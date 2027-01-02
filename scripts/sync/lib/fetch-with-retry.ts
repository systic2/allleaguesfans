// scripts/sync/lib/fetch-with-retry.ts
// 네트워크 오류·429·5xx 는 2s/4s/8s 간격으로 최대 3번 재시도, 그 외 4xx 는 즉시 실패
export async function fetchWithRetry(label: string, url: string, init: RequestInit): Promise<Response> {
  const maxRetries = 3;
  for (let attempt = 0; ; attempt++) {
    let response: Response | undefined;
    let networkError: unknown;
    try {
      response = await fetch(url, init);
    } catch (error) {
      networkError = error;
    }

    if (response?.ok) return response;

    const retryable = !response || response.status === 429 || response.status >= 500;
    const reason = response ? `${response.status} ${response.statusText}` : String(networkError);
    if (!retryable || attempt >= maxRetries) {
      console.error(`[${label}] ❌ API error: ${reason}`);
      // Throwing error here to be caught by caller
      throw new Error(`${label} API error: ${response?.status ?? reason}`, { cause: networkError });
    }

    const delayMs = 2000 * 2 ** attempt;
    console.warn(`[${label}] ⚠️  ${reason} — retrying in ${delayMs / 1000}s (${attempt + 1}/${maxRetries})`);
    await new Promise(resolve => setTimeout(resolve, delayMs));
  }
}
