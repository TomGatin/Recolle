import { getPuzzle } from '../storage/db';
import { html, type Screen } from './dom';
import { playScreen, type PlayActions } from './play';
import { tilesScreen } from './tiles';

/** Opens a saved puzzle with the screen of its game mode. */
export function gameScreen(id: string, actions: PlayActions): Screen {
  // The host takes no room: the chosen screen lays out as if it were alone.
  const el = html(`<div class="screen-host"></div>`);
  let inner: Screen | undefined;
  let destroyed = false;
  getPuzzle(id).then((rec) => {
    if (destroyed) return;
    const mode = rec?.params.mode;
    inner = rec && (mode === 'sliding' || mode === 'swap') ? tilesScreen(rec, actions) : playScreen(id, actions);
    el.append(inner.el);
  });
  return {
    el,
    destroy: () => {
      destroyed = true;
      inner?.destroy?.();
    },
  };
}
