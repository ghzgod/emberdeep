// Fullscreen toggle (TODO 1024). Every device gets a button that drops the
// browser chrome: phones, tablets, laptops, desktops. Hidden when the game
// already runs as an installed home-screen app (no chrome to drop).
//
// iPhone Safari has no element Fullscreen API at all (iPad does, prefixed),
// so there the button explains Add to Home Screen instead, which is the only
// way to get a chrome-free game on an iPhone.

const doc = document;
const root = doc.documentElement;

const fsElement = () => doc.fullscreenElement || doc.webkitFullscreenElement || null;
const apiSupported = () => !!(doc.fullscreenEnabled || doc.webkitFullscreenEnabled);

export function isStandaloneApp() {
  try {
    return matchMedia('(display-mode: fullscreen)').matches
      || matchMedia('(display-mode: standalone)').matches
      || navigator.standalone === true;
  } catch { return false; }
}

export function isFullscreen() { return !!fsElement(); }

async function enter() {
  try {
    if (root.requestFullscreen) await root.requestFullscreen({ navigationUI: 'hide' });
    else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
  } catch { /* user gesture missing or browser refused: leave the page as is */ }
}

async function exit() {
  try {
    if (doc.exitFullscreen) await doc.exitFullscreen();
    else if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
  } catch { /* already out */ }
}

export function toggleFullscreen() { return isFullscreen() ? exit() : enter(); }

const ICON_ENTER = '<svg class="ui-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5"/><path d="M20 9V4h-5"/><path d="M4 15v5h5"/><path d="M20 15v5h-5"/></svg>';
const ICON_EXIT = '<svg class="ui-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4v5H4"/><path d="M15 4v5h5"/><path d="M9 20v-5H4"/><path d="M15 20v-5h5"/></svg>';

// Wire every element matching `selector` as a fullscreen toggle and keep its
// icon/label in sync. onUnsupported(btn) runs instead of toggling on browsers
// without the API (iPhone Safari) so the caller can show the home-screen tip.
export function initFullscreenButtons(selector, { onUnsupported } = {}) {
  const buttons = [...doc.querySelectorAll(selector)];
  if (!buttons.length) return;
  const sync = () => {
    const hide = isStandaloneApp();
    const on = isFullscreen();
    for (const b of buttons) {
      b.classList.toggle('hidden', hide);
      const label = on ? 'Exit fullscreen' : 'Fullscreen';
      // data-fs-label buttons (pause menu) show icon + words; the rest are icon-only
      if (b.hasAttribute('data-fs-label')) {
        b.innerHTML = `${on ? ICON_EXIT : ICON_ENTER}<span>${label}</span>`;
        b.removeAttribute('aria-label');
      } else {
        b.innerHTML = on ? ICON_EXIT : ICON_ENTER;
        b.setAttribute('aria-label', label);
        b.title = label;
      }
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  };
  for (const b of buttons) {
    b.type = 'button';
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (apiSupported()) toggleFullscreen();
      else onUnsupported?.(b);
    });
  }
  doc.addEventListener('fullscreenchange', sync);
  doc.addEventListener('webkitfullscreenchange', sync);
  try { matchMedia('(display-mode: standalone)').addEventListener('change', sync); } catch { /* old Safari */ }
  sync();
}
