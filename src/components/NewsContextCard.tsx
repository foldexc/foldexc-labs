import { Image as ImageIcon, Quote, Repeat2 } from 'lucide-react';
import type { NewsContext } from '../services/eqnNews';

/**
 * The nested reply / quote card.
 *
 * A social post that answers another post carries that post with it.
 * The reference newswire shows it as a small inset box beneath the
 * headline, with the handle it came from and the full text — and
 * *without* any link out to the original platform.
 *
 * There is deliberately no outbound link here. FOLDEXC is a
 * self-contained desk: the card is part of the story, and clicking
 * anywhere on it opens the in-app article reader for the story it
 * belongs to. An `X ↗` affordance would take the reader off the
 * product to read the same words somewhere else.
 */
export function NewsContextCard({ context }: { context: NewsContext }) {
  const isQuote = context.kind === 'quote';

  /** The media tag, e.g. `1 image` or `2 videos`. */
  const media = mediaTag(context);

  return (
    <div
      className="news-context-card"
      role="group"
      aria-label={isQuote ? 'Quoted post' : 'Replied-to post'}
    >
      <div className="news-context-head">
        <span className="news-context-icon" aria-hidden="true">
          {isQuote ? (
            <Quote className="h-3 w-3" />
          ) : (
            <Repeat2 className="h-3 w-3" />
          )}
        </span>

        <span className="news-context-kind">
          {isQuote ? 'Quote' : 'Reply'}
          {context.handle && <span className="news-context-handle"> @{context.handle}</span>}
        </span>

        {media && (
          <span className="news-context-media">
            <ImageIcon className="h-2.5 w-2.5" aria-hidden="true" />
            {media}
          </span>
        )}
      </div>

      {context.text && <p className="news-context-text">{context.text}</p>}
    </div>
  );
}

/**
 * The media tag of the context post.
 *
 * The reference page shows `1 image` / `2 videos`, and only when the
 * post actually carried them.
 */
function mediaTag(context: NewsContext): string {
  const parts: string[] = [];
  if (context.photos > 0) parts.push(`${context.photos} image${context.photos > 1 ? 's' : ''}`);
  if (context.videos > 0) parts.push(`${context.videos} video${context.videos > 1 ? 's' : ''}`);
  return parts.join(' · ');
}
