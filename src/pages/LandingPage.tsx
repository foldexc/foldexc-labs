import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { TREG_LANDING_HTML } from '../data/tregLandingHtml';

const LANDING_STYLESHEETS = [
  'https://fonts.googleapis.com/css2?family=Geist+Pixel&family=Inter:wght@400;450;500;600;650;700&family=DM+Mono:ital,wght@0,400;0,500;1,400&display=swap',
  'https://cdn.jsdelivr.net/npm/lenis@1.3.26/dist/lenis.css',
  '/media/landing/treg-inline.css',
  '/media/landing/refinement.css',
  '/media/landing/gateway.css',
  '/media/landing/product-theme.css',
  '/media/landing/foldexc-warm-paper.css?v=7',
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

  useEffect(() => {
    const htmlEl = document.documentElement;
    const bodyEl = document.body;
    const prevHtmlClass = htmlEl.className;
    const prevSignedIn = bodyEl.getAttribute('data-signed-in');

    // Original treg.to landing uses light surface tokens by default
    htmlEl.classList.remove('dark');
    bodyEl.setAttribute('data-signed-in', 'false');
    document.title = 'FOLDEXC: OpenRouter for agent tools and data, pay per call';

    const injectedLinks: HTMLLinkElement[] = [];
    for (const href of LANDING_STYLESHEETS) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      link.dataset.tregLanding = '1';
      document.head.appendChild(link);
      injectedLinks.push(link);
    }

    let cancelled = false;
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

    const onOpenApp = () => {
      navigate('/trade');
    };
    window.addEventListener('foldexc:open-app', onOpenApp);

    const root = containerRef.current;
    const onContainerClick = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      const navTarget = el?.closest?.('[data-nav-to]') as HTMLElement | null;
      if (navTarget) {
        e.preventDefault();
        const to = navTarget.getAttribute('data-nav-to');
        if (to) navigate(to);
        return;
      }
      const cta = el?.closest?.('[data-cta-app="1"]');
      if (cta) {
        e.preventDefault();
        navigate('/trade');
      }
    };
    root?.addEventListener('click', onContainerClick);

    return () => {
      cancelled = true;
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
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: TREG_LANDING_HTML }}
    />
  );
}
