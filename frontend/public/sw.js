/**
 * ZenithFlix Service Worker — Ad-Shield Network Filter
 * Intercepts & blocks requests to known ad, popup, betting, and tracking networks
 * across all browsers and installed PWA apps without requiring any extension.
 */

const AD_DOMAINS = [
  'yourbestplace.top',
  'createlouisville.org',
  'abovedomains.com',
  'al5sm.com',
  'acscdn.com',
  'dtscout.com',
  'pemsrv.com',
  'magsrv.com',
  'tsyndicate.com',
  'realsrv.com',
  'wpadmngr.com',
  'twinrdengine.com',
  'bebi.com',
  'adsco.re',
  'bmf24.com',
  'a-ads.com',
  'popunderjs.com',
  'onclkds.com',
  'pulsevideo.net',
  'pulsevideo.cc',
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'adservice.google.com',
  'adservice.google.co',
  'pagead2.googlesyndication.com',
  'tpc.googlesyndication.com',
  'partner.googleadservices.com',
  'amazon-adsystem.com',
  'ads.pubmatic.com',
  'secure.adnxs.com',
  'ib.adnxs.com',
  'rubiconproject.com',
  'openx.net',
  'servenobid.com',
  'adsrvr.org',
  'advertising.com',
  'adtech.de',
  'yieldmanager.com',
  'atdmt.com',
  'casalemedia.com',
  'contextweb.com',
  'bidswitch.net',
  'media.net',
  'taboola.com',
  'outbrain.com',
  'revcontent.com',
  'sharethrough.com',
  'connatix.com',
  'spotxchange.com',
  'springserve.com',
  'aniview.com',
  'adlightning.com',
  'freewheel.tv',
  'smartadserver.com',
  'pubmatic.com',
  'appnexus.com',
  'criteo.com',
  'criteo.net',
  'moatads.com',
  'ad.gt',
  'adnow.com',
  'popcash.net',
  'popads.net',
  'propellerads.com',
  'adf.ly',
  'linkvertise.com',
  'go2ads.link',
  'clksite.com',
  'exoclick.com',
  'juicyads.com',
  'traffic-media.co',
  'adsterra.com',
  'scrivantath.com',
  'pushcrew.com',
  'onesignal.com',
  'hilltopads.com',
  'clickadu.com',
  'monetag.com',
  'richads.com',
  'evadav.com',
  'ad-maven.com',
  'admaven.com',
  'popunder.net',
  'zeroredirect.com',
  'trafficfactory.biz',
  'trafficjunky.com',
  'onclickbright.com',
  'onclickalgo.com',
  'galaksion.com',
  'mondiad.com',
  'yllix.com',
  'bidvertiser.com',
  'infolinks.com',
  'adcash.com',
  'bet365.com',
  '1xbet.com',
  'parimatch.com',
  'mostbet.com',
  'melbet.com',
  'stake.com',
  'dafabet.com',
  '1win.pro',
  '1win.com',
  'pin-up.bet',
  'histats.com',
  'mc.yandex.ru',
  'cloudflareinsights.com',
  'scorecardresearch.com',
  'statcounter.com',
  'googletagmanager.com',
  'google-analytics.com',
];

const AD_TLDS = new Set([
  'top', 'cfd', 'qpon', 'sbs', 'click', 'loan', 'buzz', 'monster',
  'rest', 'bar', 'cam', 'bid', 'work', 'date', 'faith', 'racing',
  'review', 'trade', 'webcam', 'win', 'hair', 'skint', 'beauty',
  'icu', 'cyou', 'xyz', 'gq', 'cf', 'tk', 'ml', 'ga',
]);

const AD_KEYWORDS = ['popunder', 'popads', 'clickunder', 'adsterra', 'scrivantath', 'propeller', 'exoclick', 'adserver', 'pulsevideo', 'yourbestplace', 'aaads', 'bestplace'];

const isAdUrl = (urlStr) => {
  try {
    const u = new URL(urlStr);
    const host = u.hostname.toLowerCase();
    if (AD_DOMAINS.some((d) => host === d || host.endsWith('.' + d))) return true;
    const tld = host.split('.').pop();
    if (tld && AD_TLDS.has(tld)) return true;
    const lower = urlStr.toLowerCase();
    if (AD_KEYWORDS.some((kw) => lower.includes(kw))) return true;
    return false;
  } catch {
    return false;
  }
};

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (e) => {
  if (isAdUrl(e.request.url)) {
    e.respondWith(new Response('', { status: 200 }));
    return;
  }
  e.respondWith(fetch(e.request));
});
