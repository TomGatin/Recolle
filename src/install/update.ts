import { $, html } from '../ui/dom';
import { APK_URL, BUILD, LATEST_RELEASE_API, releaseBuild } from '../native';

/**
 * The Android app does not update by itself (it does not come from the Play
 * Store): when a newer APK is published, the home screen offers it.
 */

const CHECKED_KEY = 'recolle.updateCheckedAt';
const LATEST_KEY = 'recolle.latestBuild';
const DISMISSED_KEY = 'recolle.updateDismissed';
/** Asks GitHub at most this often. */
const CHECK_EVERY_MS = 12 * 3600 * 1000;

/** Offer the newest build unless it is the one in place or was turned down. Pure, for tests. */
export function shouldOffer(build: number, latest: number, dismissed: number): boolean {
  // Build 0 is a local build: never nag the developer.
  return build > 0 && latest > build && latest !== dismissed;
}

async function latestBuild(now: number): Promise<number> {
  const known = Number(localStorage.getItem(LATEST_KEY)) || 0;
  if (now - (Number(localStorage.getItem(CHECKED_KEY)) || 0) < CHECK_EVERY_MS || !navigator.onLine) return known;
  try {
    const res = await fetch(LATEST_RELEASE_API, { headers: { Accept: 'application/vnd.github+json' } });
    if (!res.ok) return known;
    const latest = releaseBuild((await res.json()).tag_name);
    localStorage.setItem(CHECKED_KEY, String(now));
    localStorage.setItem(LATEST_KEY, String(latest));
    return latest;
  } catch {
    return known;
  }
}

export function updateBanner(): { el: HTMLElement; destroy(): void } {
  const el = html(`<section class="install" aria-label="Mise à jour" hidden></section>`);
  let alive = true;
  latestBuild(Date.now()).then((latest) => {
    if (!alive || !shouldOffer(BUILD, latest, Number(localStorage.getItem(DISMISSED_KEY)) || 0)) return;
    el.hidden = false;
    el.innerHTML = `<div class="install-body">
        <p>Une nouvelle version de Recolle est prête.</p>
        <button class="install-go primary">Mettre à jour</button>
      </div>
      <button class="install-close icon" aria-label="Plus tard">✕</button>`;
    $(el, '.install-close').addEventListener('click', () => {
      localStorage.setItem(DISMISSED_KEY, String(latest));
      el.hidden = true;
    });
    $(el, '.install-go').addEventListener('click', () => {
      $(el, '.install-body').innerHTML = `<p>Le téléchargement commence. Ouvre ensuite le fichier
        « Recolle.apk » et touche « Mettre à jour ». Tes puzzles sont gardés.</p>`;
      // Leaving the app's own pages: Android opens the browser, which downloads the APK.
      location.href = APK_URL;
    });
  });
  return { el, destroy: () => (alive = false) };
}
