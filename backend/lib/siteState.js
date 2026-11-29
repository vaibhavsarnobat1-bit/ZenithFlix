/**
 * ZenithFlix Site State — maintenance mode, server enable/disable toggles,
 * and live public site configuration (announcement banner, watch party toggle, accent).
 */

let _maintenance = {
  active: false,
  message: 'ZenithFlix is currently upgrading. We will be back shortly!',
  endsAt: null,
  startedAt: null,
};

let _siteConfig = {
  announcement: '',
  announcementActive: false,
  watchPartyEnabled: true,
  accentColor: 'rose', // rose | violet | emerald | amber | cyan
};

// Server enabled/disabled state: { [providerId]: boolean } (default true)
const _serverState = {};
let _appVersion = 1;

function getMaintenance() {
  if (_maintenance.active && _maintenance.endsAt) {
    const endMs = new Date(_maintenance.endsAt).getTime();
    if (!Number.isNaN(endMs) && Date.now() >= endMs) {
      _maintenance = { ..._maintenance, active: false, endsAt: null };
    }
  }
  return { ..._maintenance };
}

function setMaintenance({ active, message, durationMinutes, endsAt }) {
  const isActive = Boolean(active);
  let resolvedEndsAt = null;
  if (isActive) {
    if (endsAt) {
      const d = new Date(endsAt);
      if (!Number.isNaN(d.getTime())) resolvedEndsAt = d.toISOString();
    } else if (Number(durationMinutes) > 0) {
      resolvedEndsAt = new Date(Date.now() + Number(durationMinutes) * 60 * 1000).toISOString();
    }
  }
  _maintenance = {
    active: isActive,
    message: typeof message === 'string' && message.trim()
      ? message.trim()
      : _maintenance.message,
    endsAt: resolvedEndsAt,
    startedAt: isActive ? new Date().toISOString() : null,
  };
  return getMaintenance();
}

function getSiteConfig() {
  return { ..._siteConfig };
}

function setSiteConfig(patch = {}) {
  _siteConfig = {
    announcement: typeof patch.announcement === 'string' ? patch.announcement.trim() : _siteConfig.announcement,
    announcementActive: patch.announcementActive !== undefined ? Boolean(patch.announcementActive) : _siteConfig.announcementActive,
    watchPartyEnabled: patch.watchPartyEnabled !== undefined ? Boolean(patch.watchPartyEnabled) : _siteConfig.watchPartyEnabled,
    accentColor: ['rose', 'violet', 'emerald', 'amber', 'cyan'].includes(patch.accentColor) ? patch.accentColor : _siteConfig.accentColor,
  };
  return getSiteConfig();
}

function isServerEnabled(id) {
  return _serverState[id] !== false;
}

function getServerStates() {
  return { ..._serverState };
}

function setServerEnabled(id, enabled) {
  _serverState[id] = Boolean(enabled);
  return _serverState[id];
}

function getDisabledServerIds() {
  return Object.entries(_serverState)
    .filter(([, enabled]) => enabled === false)
    .map(([id]) => id);
}

function bumpAppVersion() {
  _appVersion += 1;
  return _appVersion;
}

function getPublicSnapshot() {
  return {
    maintenance: getMaintenance(),
    siteConfig: getSiteConfig(),
    disabledServers: getDisabledServerIds(),
    appVersion: _appVersion,
    updatedAt: new Date().toISOString(),
  };
}

module.exports = {
  getMaintenance,
  setMaintenance,
  getSiteConfig,
  setSiteConfig,
  isServerEnabled,
  getServerStates,
  setServerEnabled,
  getDisabledServerIds,
  bumpAppVersion,
  getPublicSnapshot,
};
