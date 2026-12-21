import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { io } from 'socket.io-client';
import { Megaphone, RefreshCw, Sparkles, X } from 'lucide-react';
import TopNav from './components/TopNav';
import ErrorBoundary from './components/ErrorBoundary';
import IntroSplash from './components/IntroSplash';
import MaintenanceScreen from './components/MaintenanceScreen';
import GlobalReportButton from './components/GlobalReportButton';
import { ToastHost } from './components/ui';
import { PrefsProvider } from './context/Prefs';
import { API, SOCKET_ORIGIN } from './lib/config';
import { loadProviders, resetProvidersCache } from './lib/providers';
import { spring, useMotionSafe } from './lib/motion';

/* One chunk per route: the browse shell stays small and the socket player only
   downloads when someone actually opens a theatre room. */
const Browse = lazy(() => import('./pages/Browse'));
const Catalog = lazy(() => import('./pages/Catalog'));
const SearchPage = lazy(() => import('./pages/SearchPage'));
const Sports = lazy(() => import('./pages/Sports'));
const Watch = lazy(() => import('./pages/Watch'));
const TheatreRoom = lazy(() => import('./pages/TheatreRoom'));
const GroupCreation = lazy(() => import('./pages/GroupCreation'));
const Auth = lazy(() => import('./pages/Auth'));

/** Placeholder shown while a route chunk arrives — matches the shell's rhythm. */
function RouteSkeleton() {
  return (
    <div className="min-h-screen bg-background px-[4vw] pt-[calc(var(--nav-h,94px)+40px)]">
      <div className="mx-auto max-w-[1180px]">
        <div className="shimmer h-8 w-52 rounded-xl" />
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="shimmer aspect-[2/3] rounded-2xl" style={{ animationDelay: `${i * 45}ms` }} />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Route-level transition: opacity crossfade without CSS transform so fixed modals & touch scrolling work cleanly on iOS/Android. */
function Page({ children, className = '', scope }) {
  const safe = useMotionSafe();
  const wrapped = <ErrorBoundary scope={scope}>{children}</ErrorBoundary>;
  if (safe) return <div className={className}>{wrapped}</div>;
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22 }}
      className={className}
    >
      {wrapped}
    </motion.div>
  );
}

/**
 * Global popup / ad-redirect shield.
 *
 * Several embed servers fire window.open() or location.href redirect right after
 * the page loads. This interceptor runs once at startup, overrides window.open
 * globally, and blocks any call whose URL is on our ad list.  The cage iframe
 * sandbox (allow-scripts without allow-popups) already kills popups from inside
 * the frame; this guard adds a second layer for edge-cases where the sandbox is
 * not applied (sandboxOk === false hosts, or when cageOff is set by some race).
 */
const AD_BLOCK_HOSTS = new Set([
  'yourbestplace.top', 'pulsevideo.net', 'pulsevideo.cc', 'pulsevideo.tv',
  'createlouisville.org', 'abovedomains.com', 'al5sm.com', 'acscdn.com',
  'dtscout.com', 'pemsrv.com', 'magsrv.com', 'tsyndicate.com', 'realsrv.com',
  'wpadmngr.com', 'twinrdengine.com', 'bebi.com', 'adsco.re', 'bmf24.com',
  'a-ads.com', 'popunderjs.com', 'onclkds.com', 'doubleclick.net',
  'googlesyndication.com', 'adsterra.com', 'scrivantath.com', 'exoclick.com', 'propellerads.com',
  'popcash.net', 'popads.net', 'monetag.com', 'ad-maven.com', 'admaven.com',
  'onclickbright.com', 'onclickalgo.com', 'adsrvr.org', 'trafficfactory.biz',
  'trafficjunky.com', 'galaksion.com', 'yllix.com', 'bidvertiser.com',
]);
const AD_BLOCK_TLDS = new Set(['top','cfd','qpon','sbs','loan','buzz','bar','cam','bid','faith','racing','review','trade','win','icu','cyou','click','rest','work','date','webcam','monster']);
const SAFE_POPUP_HOSTS = ['youtube.com', 'youtu.be', 'themoviedb.org', 'vercel.app', 'zenithflix'];

function isAdUrl(urlStr) {
  try {
    const u = new URL(urlStr, window.location.href);
    const host = u.hostname.toLowerCase();
    if (host === window.location.hostname.toLowerCase()) return false;
    if (AD_BLOCK_HOSTS.has(host)) return true;
    for (const d of AD_BLOCK_HOSTS) if (host.endsWith('.' + d)) return true;
    const tld = host.split('.').pop();
    if (tld && AD_BLOCK_TLDS.has(tld)) return true;
    if (['popunder','popads','clickunder','yourbestplace','pulsevideo','adsterra','scrivantath','propeller','exoclick','monetag'].some((kw) => urlStr.toLowerCase().includes(kw))) return true;
    return false;
  } catch { return false; }
}

function isSafeExternalPopup(urlStr) {
  try {
    const u = new URL(urlStr, window.location.href);
    const host = u.hostname.toLowerCase();
    if (host === window.location.hostname.toLowerCase()) return true;
    return SAFE_POPUP_HOSTS.some((safe) => host === safe || host.endsWith('.' + safe));
  } catch { return false; }
}

// Override window.open + capture target=_blank clicks once at startup
(function installPopupShield() {
  if (typeof window === 'undefined') return;
  const _open = window.open.bind(window);
  window.open = function(url, ...rest) {
    const s = url ? String(url) : '';
    const onPlayerRoute = /^\/(watch|room)/.test(window.location.pathname);
    if ((s && isAdUrl(s)) || (onPlayerRoute && !isSafeExternalPopup(s))) {
      console.warn('[ZenithFlix Ad-Shield] Blocked popup:', url);
      return null;
    }
    return _open(url, ...rest);
  };
  document.addEventListener('click', (e) => {
    const a = e.target?.closest?.('a[href]');
    if (!a) return;
    const href = a.getAttribute('href') || '';
    if (a.target === '_blank' && isAdUrl(href)) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
})();

/** Ambient 3D aurora — slow-depth orbs floating behind every screen. */
function Aurora() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <span className="aurora-orb aurora-orb--rose -left-32 -top-24 h-[26rem] w-[26rem] bg-primary/10" />
      <span className="aurora-orb aurora-orb--violet -right-40 top-1/3 h-[30rem] w-[30rem] bg-secondary/10" />
      <span className="aurora-orb aurora-orb--gold bottom-[-12rem] left-1/3 h-[24rem] w-[24rem] bg-gold/[0.06]" />
    </div>
  );
}

/**
 * Query keys that describe a moment rather than a page. A watch-together
 * countdown ticks by rewriting `start`, and refreshing it must never tear down
 * the player the two viewers are already watching — so these stay out of the
 * route key that decides when a page remounts.
 */
const TRANSIENT_PARAMS = ['together', 'start', 'at', 'invite'];

function stableSearch(search) {
  const q = new URLSearchParams(search);
  TRANSIENT_PARAMS.forEach((key) => q.delete(key));
  const out = q.toString();
  return out ? `?${out}` : '';
}

function Shell() {
  const location = useLocation();
  const inTheatre = location.pathname.startsWith('/room');
  const routeKey = inTheatre ? location.pathname : location.pathname + stableSearch(location.search);
  const [siteState, setSiteState] = useState(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const isInstalledApp =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)')?.matches || window.navigator.standalone === true);

  const fetchSiteState = useCallback(() => {
    fetch(`${API}/site-state`, { signal: AbortSignal.timeout?.(6000) })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setSiteState(data);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchSiteState();
    if (!SOCKET_ORIGIN) return undefined;
    const sock = io(SOCKET_ORIGIN, { transports: ['websocket', 'polling'] });
    sock.on('site:state', (snapshot) => {
      setSiteState(snapshot);
      setBannerDismissed(false);
    });
    sock.on('site:servers', () => {
      resetProvidersCache();
      loadProviders(true).catch(() => {});
    });
    sock.on('site:update', () => {
      // Browser website updates automatically; installed mobile/desktop app shows update prompt
      if (isInstalledApp) {
        setUpdateAvailable(true);
      } else {
        window.location.reload();
      }
    });
    return () => sock.disconnect();
  }, [fetchSiteState, isInstalledApp]);

  // Detect Service Worker updates: auto-reload on website, prompt in installed PWA app
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return undefined;
    let refreshing = false;
    const triggerUpdate = () => {
      if (refreshing) return;
      refreshing = true;
      if (isInstalledApp) {
        setUpdateAvailable(true);
      } else {
        window.location.reload();
      }
    };
    navigator.serviceWorker.addEventListener('controllerchange', triggerUpdate);
    navigator.serviceWorker.getRegistration().then((reg) => {
      if (!reg) return;
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw?.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            triggerUpdate();
          }
        });
      });
    }).catch(() => {});
    return () => navigator.serviceWorker.removeEventListener('controllerchange', triggerUpdate);
  }, [isInstalledApp]);

  /*
   * An SPA keeps the previous page's scroll offset when a route swaps in, so
   * opening the player from a scrolled browse row could land the window halfway
   * down a page that is still filling in — which reads as a black screen.
   * Manual restoration also stops the browser putting us back at the bottom on
   * reload.
   */
  useEffect(() => {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
  }, [routeKey]);

  const maintenance = siteState?.maintenance;
  const siteConfig = siteState?.siteConfig;

  if (maintenance?.active) {
    return (
      <div className="relative min-h-screen bg-background text-textMain">
        {/* Enter animation plays first, then reveals Website Updating screen */}
        <IntroSplash />
        <MaintenanceScreen maintenance={maintenance} onExpired={fetchSiteState} />
      </div>
    );
  }

  return (
    <div className="relative min-h-screen bg-background text-textMain">
      <Aurora />
      <IntroSplash />
      {!inTheatre && <TopNav />}
      {!inTheatre && siteConfig?.announcementActive && siteConfig?.announcement && !bannerDismissed && (
        <div className="fixed inset-x-0 top-[58px] z-[85] flex items-center justify-center gap-2 border-b border-primary/30 bg-primary/20 px-4 py-1.5 text-center text-xs font-semibold text-white backdrop-blur-xl">
          <Megaphone className="h-3.5 w-3.5 shrink-0 text-primaryLight" />
          <span className="truncate">{siteConfig.announcement}</span>
          <button
            onClick={() => setBannerDismissed(true)}
            className="ml-2 rounded p-0.5 text-white/70 hover:text-white"
            aria-label="Dismiss announcement"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      <Suspense fallback={<RouteSkeleton />}>
        <AnimatePresence mode="wait" initial={false}>
          <Routes location={location} key={routeKey}>
            <Route path="/" element={<Page scope="Browse"><Browse /></Page>} />
            <Route path="/catalog/:type" element={<Page scope="Catalog"><Catalog mode="discover" /></Page>} />
            <Route path="/new" element={<Page scope="New & Popular"><Catalog mode="new" /></Page>} />
            <Route path="/new/:type" element={<Page scope="New & Popular"><Catalog mode="new" /></Page>} />
            <Route path="/my-list" element={<Page scope="My List"><Catalog mode="my-list" /></Page>} />
            <Route path="/my-list/:type" element={<Page scope="My List"><Catalog mode="my-list" /></Page>} />
            <Route path="/search" element={<Page scope="Search"><SearchPage /></Page>} />
            <Route path="/sports" element={<Page scope="Sports"><Sports /></Page>} />
            <Route path="/watch/:type/:id" element={<Page scope="Player"><Watch /></Page>} />
            <Route path="/room/:roomId" element={<Page scope="Watch party"><TheatreRoom /></Page>} />
            <Route path="/create-group" element={<Page scope="Create room"><GroupCreation /></Page>} />
            <Route path="/auth" element={<Page scope="Sign in"><Auth /></Page>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AnimatePresence>
      </Suspense>
      <ToastHost />
      <GlobalReportButton />
      {isInstalledApp && updateAvailable && (
        <div className="fixed bottom-16 left-4 right-4 z-[130] mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-primary/40 bg-[#12121b]/95 px-4 py-3 text-xs text-white shadow-2xl backdrop-blur-xl sm:bottom-5">
          <div className="flex items-center gap-2.5">
            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-primary/20 text-primaryLight">
              <Sparkles className="h-4 w-4 animate-pulse" />
            </div>
            <div>
              <p className="font-bold text-white">App Update Available</p>
              <p className="text-[11px] text-textMuted">New changes ready — tap to update now</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-primary to-secondary px-3 py-1.5 font-bold text-white shadow-glow-sm"
            >
              <RefreshCw className="h-3 w-3" /> Update App
            </button>
            <button
              onClick={() => setUpdateAvailable(false)}
              className="rounded-lg p-1 text-textMuted hover:text-white"
              aria-label="Dismiss update"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <PrefsProvider>
      <BrowserRouter>
        <Shell />
      </BrowserRouter>
    </PrefsProvider>
  );
}
