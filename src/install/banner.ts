import { $, html } from '../ui/dom';
import { NATIVE } from '../native';
import { installHint, type InstallHint } from './hint';
import { updateBanner } from './update';

/** Chrome's install event; not in the TypeScript DOM types yet. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'recolle.installDismissedAt';

let deferred: BeforeInstallPromptEvent | undefined;
let installed = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((f) => f());

// The event can fire before any screen exists: catch it as soon as the module loads.
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferred = e as BeforeInstallPromptEvent;
  notify();
});
window.addEventListener('appinstalled', () => {
  installed = true;
  deferred = undefined;
  notify();
});

function currentHint(): InstallHint {
  const nav = navigator as Navigator & { standalone?: boolean };
  const dismissed = Number(localStorage.getItem(DISMISS_KEY));
  return installHint({
    standalone: installed || matchMedia('(display-mode: standalone)').matches || nav.standalone === true,
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
    canPrompt: deferred !== undefined,
    dismissedAt: dismissed > 0 ? dismissed : undefined,
    now: Date.now(),
  });
}

const SHARE_ICON =
  '<svg class="inline-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5v10h14V11h-1"/></svg>';
const ADD_ICON =
  '<svg class="inline-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/></svg>';
const MENU_ICON =
  '<svg class="inline-icon" aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>';

const BODY: Record<Exclude<InstallHint, 'none'>, string> = {
  prompt: `<p>Installe Recolle sur cet appareil pour l'ouvrir comme une app, même sans internet.</p>
    <button class="install-go primary">Installer Recolle</button>`,
  ios: `<p>Pour installer Recolle sur cet appareil :</p>
    <ol>
      <li>touche le bouton Partager ${SHARE_ICON} en bas de Safari ;</li>
      <li>choisis « Sur l'écran d'accueil » ${ADD_ICON}.</li>
    </ol>`,
  'android-manual': `<p>Pour installer Recolle sur cet appareil :</p>
    <ol>
      <li>touche le menu ${MENU_ICON} en haut du navigateur ;</li>
      <li>choisis « Installer l'application » ou « Ajouter à l'écran d'accueil ».</li>
    </ol>`,
};

/**
 * Banner that helps people install the app. It updates itself when the
 * browser makes the one-tap install available, and hides once installed.
 */
export function installBanner(): { el: HTMLElement; destroy(): void } {
  // The Android app is installed already; it offers its updates instead.
  if (NATIVE) return updateBanner();
  const el = html(`<section class="install" aria-label="Installer l'app" hidden></section>`);

  const render = () => {
    const hint = currentHint();
    el.hidden = hint === 'none';
    if (hint === 'none') return el.replaceChildren();
    el.innerHTML = `<div class="install-body">${BODY[hint]}</div>
      <button class="install-close icon" aria-label="Plus tard">✕</button>`;
    $(el, '.install-close').addEventListener('click', () => {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
      render();
    });
    el.querySelector('.install-go')?.addEventListener('click', async () => {
      const ev = deferred;
      if (!ev) return;
      deferred = undefined; // a prompt can only be used once
      await ev.prompt();
      const { outcome } = await ev.userChoice;
      if (outcome === 'accepted') installed = true;
      render();
    });
  };

  listeners.add(render);
  render();
  return { el, destroy: () => listeners.delete(render) };
}
