import { ProviderError, type Ticker } from './domain.js';

/** Strict simulation-only gate. Retrieval time never substitutes for source time. */
export function validatePaperQuote(quote:Ticker, now:number, maxAgeMs=60000):number {
 if(!Number.isFinite(now)||!Number.isFinite(maxAgeMs)||maxAgeMs<=0||maxAgeMs>600000) throw new ProviderError('INVALID_FRESHNESS_POLICY','Invalid quote freshness policy.');
 const source=quote.sourceTimestamp===null?NaN:Date.parse(quote.sourceTimestamp);
 const fetched=Date.parse(quote.fetchedAt);
 if(!Number.isFinite(source)||!Number.isFinite(fetched)||source>now||fetched>now||source>fetched||now-source>maxAgeMs||now-fetched>maxAgeMs) throw new ProviderError('STALE_PAPER_QUOTE','Simulation requires a recent, verifiable exchange quote.');
 if(quote.exchange!=='mercado_bitcoin'||quote.currency!=='BRL'||!(/^[A-Z0-9]{2,15}-BRL$/).test(quote.pair)) throw new ProviderError('INVALID_PAPER_QUOTE','Unexpected quote origin or currency.');
 const prices=[quote.last,quote.buy,quote.sell].map(Number);
 if(prices.some(p=>!Number.isFinite(p)||p<=0)) throw new ProviderError('INVALID_PAPER_QUOTE','Invalid exchange price.');
 return prices[0]!;
}
