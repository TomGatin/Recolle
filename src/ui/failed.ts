import { $ } from './dom';

/**
 * Replaces an endless "loading" with what went wrong and two ways out.
 * The technical detail is shown small, so it can be read out when asking for help.
 */
export function showLoadingFailed(loading: HTMLElement, err: unknown, actions: { retry(): void; back(): void }): void {
  console.error(err);
  loading.hidden = false;
  loading.classList.add('failed');
  loading.innerHTML = `
    <p class="failed-title">Ce puzzle n'a pas pu être préparé sur cet appareil.</p>
    <p class="failed-hint">Ferme les autres applications, puis réessaie. Avec moins de pièces, cela passe souvent.</p>
    <div class="failed-actions">
      <button class="primary retry">Réessayer</button>
      <button class="secondary back-home">Retour</button>
    </div>
    <p class="failed-detail"></p>`;
  $(loading, '.failed-detail').textContent = `Détail : ${err instanceof Error ? err.message : String(err)}`;
  $(loading, '.retry').addEventListener('click', actions.retry);
  $(loading, '.back-home').addEventListener('click', actions.back);
}
