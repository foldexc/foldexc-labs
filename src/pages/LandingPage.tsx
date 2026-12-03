import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { TREG_LANDING_HTML } from '../data/tregLandingHtml';
import { getAppUrl, getDocsUrl, isLocalOrPreviewHost } from '../utils/domains';

const LANDING_STYLESHEETS = [
  'https://fonts.googleapis.com/css2?family=Geist+Pixel&family=Inter:wght@400;450;500;600;650;700&family=DM+Mono:ital,wght@0,400;0,500;1,400&display=swap',
  'https://cdn.jsdelivr.net/npm/lenis@1.3.26/dist/lenis.css',
  '/media/landing/treg-inline.css',
  '/media/landing/refinement.css',
  '/media/landing/gateway.css',
  '/media/landing/product-theme.css',
  '/media/landing/foldexc-warm-paper.css?v=10',
];

const LANDING_SCRIPTS = [
  'https://cdn.jsdelivr.net/npm/lenis@1.3.26/dist/lenis.min.js',
  '/media/landing/hero-opening.js',
  '/media/landing/treg-landing-init.js',
  '/media/landing/catalog-drum.js',
  '/media/landing/refinement.js',
  '/media/landing/gateway.js',
  '/media/landing/hero-particles.js',
  '/media/landing/command-beam.js',
];

export default function LandingPage() {
  const containerRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const [stylesReady, setStylesReady] = useState(false);

  useEffect(() => {
    const htmlEl = document.documentElement;
    const bodyEl = document.body;
    const prevHtmlClass = htmlEl.className;
    const prevSignedIn = bodyEl.getAttribute('data-signed-in');

    // Original treg.to landing uses light surface tokens by default
    htmlEl.classList.remove('dark');
    bodyEl.setAttribute('data-signed-in', 'false');
    document.title = 'FOLDEXC · Solana MCP Router & Super-App';

    let cancelled = false;
    const injectedLinks: HTMLLinkElement[] = [];
    const localStylePromises: Promise<void>[] = [];

    for (const href of LANDING_STYLESHEETS) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      link.dataset.tregLanding = '1';
      if (href.startsWith('/media/landing/')) {
        localStylePromises.push(
          new Promise<void>((resolve) => {
            link.onload = () => resolve();
            link.onerror = () => resolve();
          }),
        );
      }
      document.head.appendChild(link);
      injectedLinks.push(link);
    }

    const fallbackTimer = window.setTimeout(() => {
      if (!cancelled) setStylesReady(true);
    }, 180);

    void Promise.all(localStylePromises).then(() => {
      window.clearTimeout(fallbackTimer);
      if (!cancelled) setStylesReady(true);
    });

    const injectedScripts: HTMLScriptElement[] = [];

    const loadScript = (src: string) =>
      new Promise<void>((resolve) => {
        if (cancelled) return resolve();
        const s = document.createElement('script');
        s.src = src;
        s.async = false;
        s.dataset.tregLanding = '1';
        s.onload = () => resolve();
        s.onerror = () => resolve();
        document.body.appendChild(s);
        injectedScripts.push(s);
      });

    (async () => {
      for (const src of LANDING_SCRIPTS) {
        if (cancelled) break;
        await loadScript(src);
      }
    })();

    const openAppRoute = (path = '/app') => {
      if (isLocalOrPreviewHost()) {
        navigate(path);
      } else {
        window.location.href = getAppUrl(path);
      }
    };

    const onOpenApp = () => {
      openAppRoute('/app');
    };
    window.addEventListener('foldexc:open-app', onOpenApp);

    const root = containerRef.current;
    const onContainerClick = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      const ctab = el?.closest?.('.ctab') as HTMLElement | null;
      if (ctab) {
        const label = ctab.textContent?.trim();
        if (label) document.title = `${label} · FOLDEXC`;
      }
      const anchor = el?.closest?.('a[href^="#"]') as HTMLAnchorElement | null;
      if (anchor) {
        const hash = anchor.getAttribute('href') || '';
        const sectionTitle =
          hash === '#catalog'
            ? 'The Catalog'
            : hash === '#why'
              ? 'Architecture & Pricing'
              : anchor.textContent?.trim();
        if (sectionTitle) document.title = `${sectionTitle} · FOLDEXC`;
      }
      const docsLink = el?.closest?.('a[href*="docs.foldexc.xyz"]') as HTMLAnchorElement | null;
      if (docsLink && isLocalOrPreviewHost()) {
        e.preventDefault();
        navigate(getDocsUrl());
        return;
      }
      const navTarget = el?.closest?.('[data-nav-to]') as HTMLElement | null;
      if (navTarget) {
        e.preventDefault();
        const to = navTarget.getAttribute('data-nav-to');
        if (!to) return;
        const isOpenAppBtn = navTarget.classList.contains('candy');
        const isAppRoute =
          to === '/app' ||
          to === '/chat' ||
          to === '/trade' ||
          to === '/news' ||
          to === '/markets' ||
          to === '/explore' ||
          to === '/predictions';
        if (isOpenAppBtn) {
          openAppRoute('/app');
        } else if (isAppRoute && !isLocalOrPreviewHost()) {
          window.location.href = getAppUrl(to);
        } else {
          navigate(to);
        }
        return;
      }
      const cta = el?.closest?.('[data-cta-app="1"]');
      if (cta) {
        e.preventDefault();
        openAppRoute('/app');
      }
    };
    root?.addEventListener('click', onContainerClick);

    return () => {
      cancelled = true;
      window.clearTimeout(fallbackTimer);
      window.removeEventListener('foldexc:open-app', onOpenApp);
      root?.removeEventListener('click', onContainerClick);

      for (const link of injectedLinks) link.remove();
      for (const s of injectedScripts) s.remove();

      htmlEl.className = prevHtmlClass;
      if (prevSignedIn === null) {
        bodyEl.removeAttribute('data-signed-in');
      } else {
        bodyEl.setAttribute('data-signed-in', prevSignedIn);
      }
    };
  }, [navigate]);

  return (
    <div
      ref={containerRef}
      style={{
        opacity: stylesReady ? 1 : 0,
        transition: 'opacity 100ms ease-out',
      }}
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: TREG_LANDING_HTML }}
    />
  );
}
