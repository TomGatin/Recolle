import { giftFile } from '../gift/share';
import { MESSAGE_MAX } from '../gift/gift';
import type { PuzzleRecord } from '../storage/db';
import { $, html } from './dom';
import { ICONS } from './icons';
import { shareOrSave } from './replay';

/**
 * "Offrir": a header button and its dialog. The puzzle leaves as a picture,
 * with an optional name and message shown at the end.
 */
export function giftControls(getRec: () => PuzzleRecord | undefined): { button: HTMLElement; dialog: HTMLDialogElement } {
  const button = html(`<button class="icon gift" aria-label="Offrir ce puzzle">${ICONS.gift}</button>`);
  const dialog = html<HTMLDialogElement>(`
    <dialog class="gift-dialog">
      <h2>Offrir ce puzzle</h2>
      <p>La personne reçoit un document PDF, qui passe par WhatsApp, Teams ou un e-mail. Elle l'ouvre avec Recolle : Partager, puis Recolle.</p>
      <label><span>Ton prénom <span class="optional">(facultatif)</span></span><input class="gift-from" maxlength="40" autocomplete="given-name" /></label>
      <label><span>Un message, montré à la fin du puzzle <span class="optional">(facultatif)</span></span><textarea class="gift-message" rows="3" maxlength="${MESSAGE_MAX}"></textarea></label>
      <p class="gift-note" aria-live="polite"></p>
      <div class="dialog-actions">
        <button class="secondary cancel">Fermer</button>
        <button class="primary send">${ICONS.gift}Envoyer</button>
      </div>
    </dialog>`);
  const note = $(dialog, '.gift-note');
  const send = $<HTMLButtonElement>(dialog, '.send');
  button.addEventListener('click', () => {
    note.textContent = '';
    dialog.showModal();
  });
  $(dialog, '.cancel').addEventListener('click', () => dialog.close());
  send.addEventListener('click', async () => {
    const rec = getRec();
    if (!rec) return;
    send.disabled = true;
    note.textContent = 'Préparation…';
    try {
      const file = await giftFile(
        rec,
        $<HTMLTextAreaElement>(dialog, '.gift-message').value,
        $<HTMLInputElement>(dialog, '.gift-from').value,
      );
      const how = await shareOrSave(file);
      note.textContent =
        how === 'saved'
          ? "Le document est dans tes téléchargements : envoie-le avec l'app de ton choix."
          : how === 'shared'
            ? 'Envoyé !'
            : '';
      if (how === 'shared') dialog.close();
    } catch (err) {
      console.error(err);
      note.textContent = "Impossible de préparer le cadeau. Réessaie.";
    } finally {
      send.disabled = false;
    }
  });
  return { button, dialog };
}

/** The words of the person who gave the puzzle, for the win screen. */
export function giftWords(rec: PuzzleRecord): HTMLElement | undefined {
  const g = rec.gift;
  if (!g?.message && !g?.from) return undefined;
  const el = html(`<figure class="win-gift"><blockquote></blockquote><figcaption></figcaption></figure>`);
  $(el, 'blockquote').textContent = g.message ?? '';
  $(el, 'blockquote').hidden = !g.message;
  $(el, 'figcaption').textContent = g.from ? `${g.from}` : '';
  return el;
}
