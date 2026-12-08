import { ProviderError, type ExchangeAdapter, type Ticker } from '../domain.js';

type RemoteTicker = { pair?: unknown; last?: unknown; buy?: unknown; sell?: unknown; date?: unknown };
export class MercadoBitcoinAdapter implements ExchangeAdapter {
  readonly id = 'mercado_bitcoin' as const;
  readonly capabilities = ['ticker'] as const;
  constructor(private readonly transport: typeof fetch = fetch) {}
  async getTicker(pair: string): Promise<Ticker> {
    if (!/^[A-Z0-9]{2,15}-BRL$/.test(pair)) {
      throw new ProviderError('INVALID_PAIR', 'Use a pair such as BTC-BRL, ETH-BRL or SOL-BRL.');
    }
    const url = new URL('https://api.mercadobitcoin.net/api/v4/tickers');
    url.searchParams.set('symbols', pair);
    let response: Response;
    try {
      response = await this.transport(url.toString(), { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(8000), headers: { Accept: 'application/json' } });
    } catch {
      throw new ProviderError('PROVIDER_UNAVAILABLE', 'Mercado Bitcoin ticker is temporarily unreachable.');
    }
    if (response.status >= 300 && response.status < 400) {
      throw new ProviderError('PROVIDER_REDIRECT', 'Mercado Bitcoin public ticker returned HTTP '+response.status+' instead of market data. Prices unavailable; contact provider if it persists.');
    }
    if (!response.ok) throw new ProviderError('PROVIDER_HTTP_ERROR', 'Mercado Bitcoin public ticker returned HTTP '+response.status+'. Prices unavailable.');
    if (!response.headers.get('content-type')?.toLowerCase().includes('application/json')) {
      throw new ProviderError('INVALID_PROVIDER_RESPONSE', 'Mercado Bitcoin returned non-JSON data. Prices unavailable.');
    }
    let body: unknown;
    try { body = await response.json(); } catch { throw new ProviderError('INVALID_PROVIDER_RESPONSE', 'Invalid ticker JSON.'); }
    const row = Array.isArray(body) ? body.find((r: RemoteTicker) => r && r.pair === pair) as RemoteTicker | undefined : undefined;
    if (!row || typeof row.last !== 'string' || typeof row.buy !== 'string' || typeof row.sell !== 'string') {
      throw new ProviderError('INVALID_PROVIDER_RESPONSE', 'Ticker values were not available in the expected format.');
    }
    const valid = [row.last, row.buy, row.sell].every(v => /^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(v as string) && Number.isFinite(Number(v)) && Number(v) > 0);
    if (!valid) throw new ProviderError('INVALID_PROVIDER_RESPONSE', 'Ticker contains invalid prices.');
    // Keep missing or implausible source timestamps distinct from retrieval time.
    const raw = row.date;
    const ms = typeof raw === 'number' && Number.isFinite(raw)
      ? (raw > 1e17 ? raw / 1e6 : raw > 1e14 ? raw / 1e3 : raw > 1e11 ? raw : raw * 1000)
      : NaN;
    const now = Date.now();
    const sourceTimestamp = Number.isFinite(ms) && ms >= Date.UTC(2010,0,1) && ms <= now + 300000
      ? new Date(ms).toISOString() : null;
    return { exchange: this.id, pair, currency: 'BRL', last: row.last, buy: row.buy, sell: row.sell, sourceTimestamp, fetchedAt: new Date().toISOString() };
  }
}
