/**
 * Host-based subdomain routing & cross-subdomain URL helpers for FOLDEXC:
 * - foldexc.xyz       -> Landing Page
 * - app.foldexc.xyz   -> App Workspace (AI Chat, News, Markets, Explore, Trade, Predictions)
 * - docs.foldexc.xyz  -> Documentation Workspace
 * - localhost / *.vercel.app -> Path-based fallback (/, /app, /docs)
 */

function currentHostname(): string {
  if (typeof window === 'undefined') return '';
  return window.location.hostname.toLowerCase();
}

export function isLocalOrPreviewHost(): boolean {
  const host = currentHostname();
  if (!host) return true;
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.local') ||
    host.startsWith('192.168.') ||
    host.endsWith('.vercel.app')
  );
}

export function isAppSubdomain(): boolean {
  const host = currentHostname();
  return host === 'app.foldexc.xyz' || host.startsWith('app.');
}

export function isDocsSubdomain(): boolean {
  const host = currentHostname();
  return host === 'docs.foldexc.xyz' || host.startsWith('docs.');
}

export function getMarketingUrl(): string {
  return isLocalOrPreviewHost() ? '/' : 'https://foldexc.xyz';
}

export function getAppUrl(path = '/app'): string {
  if (isLocalOrPreviewHost()) return path;
  const suffix = path === '/app' || path === '/' ? '' : path.startsWith('/') ? path : `/${path}`;
  return `https://app.foldexc.xyz${suffix}`;
}

export function getDocsUrl(): string {
  if (isLocalOrPreviewHost()) return '/docs';
  return (import.meta.env.VITE_DOCS_URL as string) || 'https://docs.foldexc.xyz';
}
