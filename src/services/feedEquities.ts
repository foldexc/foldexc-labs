/**
 * Teaches the client about the equities it sees in the feed.
 *
 * eqn's US-equity move feed names hundreds of listed companies in the
 * "MU (Micron Technology, Inc.)" form. FOLDEXC ships a table of the
 * companies it is built around, but the feed names far more — and a
 * pill for one of them must still open the TradFi modal rather than
 * the crypto one.
 *
 * The gateway resolves each mention and ships the company name with
 * it, so the browser and the gateway always agree on what is an
 * equity. This helper copies that decision into the client's own
 * registry.
 */
import { registerEquity } from '../data/equities';
import type { NewsFeed } from '../services/eqnNews';

/** Register every stonk in a feed as an equity. */
export function registerFeedEquities(feed: NewsFeed): void {
  for (const story of feed.items ?? []) {
    for (const token of story.relatedTokens ?? []) {
      if (token.assetType !== 'stonk') continue;
      registerEquity(token.symbol, { name: token.name });
    }
  }
}
