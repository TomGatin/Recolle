/**
 * The four looks of the app. They share every screen; a theme only changes
 * colours, the font (both in style.css, under `[data-theme]`) and how the
 * game table is drawn (below, for PixiJS).
 */
export type ThemeId = 'carton' | 'labo' | 'bois' | 'chocolat';

export const DEFAULT_THEME: ThemeId = 'carton';

/** How the game table and the pieces' shadows look. Sizes are in piece sizes. */
export interface GameLook {
  /** Colour around the board. */
  table: number;
  board: {
    /** Optional frame around the board (felt edge, photo mat, wooden frame). */
    frame?: { color: number; margin: number; radius: number };
    fill: number;
    line: { color: number; alpha: number; width: number };
    /** Every cut of the puzzle drawn on the board, like a printer's die line. */
    dieline?: { color: number; alpha: number; width: number };
    /** Printer's crop marks at the board's corners. */
    cropMarks?: { color: number; length: number; offset: number };
    /** Each piece's empty slot, like a wooden puzzle tray. */
    slots?: { stroke: number; width: number };
  };
  /** Shadow under the free pieces: blur 0 gives a hard, toy-like shadow. */
  shadow: { color: number; alpha: number; blur: number; dx: number; dy: number };
  /** Opacity of the model image shown on the board. */
  ghostAlpha: number;
}

export interface Theme {
  id: ThemeId;
  /** Name and one-line description shown in the Apparence screen. */
  name: string;
  description: string;
  /** Browser UI colour (status bar on Android). */
  chrome: string;
  game: GameLook;
}

export const THEMES: Record<ThemeId, Theme> = {
  carton: {
    id: 'carton',
    name: 'Carton',
    description: 'Boîte en carton et tapis de feutre.',
    chrome: '#C9AD86',
    game: {
      table: 0x2e5a4b,
      board: {
        fill: 0x386a59,
        line: { color: 0xffffff, alpha: 0.18, width: 0.03 },
      },
      shadow: { color: 0x000000, alpha: 0.45, blur: 0.05, dx: 0, dy: 0.05 },
      ghostAlpha: 0.25,
    },
  },
  labo: {
    id: 'labo',
    name: 'Labo photo',
    description: 'Tirages photo et traits de coupe.',
    chrome: '#DDE1E4',
    game: {
      table: 0xdde1e4,
      board: {
        frame: { color: 0xffffff, margin: 0.18, radius: 0 },
        fill: 0xf3f4f6,
        line: { color: 0xd6006f, alpha: 0, width: 0 },
        dieline: { color: 0xd6006f, alpha: 0.75, width: 0.012 },
        cropMarks: { color: 0x1a2333, length: 0.14, offset: 0.3 },
      },
      shadow: { color: 0x1a2333, alpha: 0.3, blur: 0.03, dx: 0, dy: 0.025 },
      ghostAlpha: 0.22,
    },
  },
  bois: {
    id: 'bois',
    name: 'Bois peint',
    description: 'Couleurs vives, comme un jouet en bois.',
    chrome: '#2342C8',
    game: {
      table: 0x2342c8,
      board: {
        frame: { color: 0xffc21a, margin: 0.25, radius: 0.3 },
        fill: 0xdce4ff,
        line: { color: 0x0f1d5c, alpha: 0.15, width: 0.02 },
        slots: { stroke: 0xb4c2f5, width: 0.025 },
      },
      shadow: { color: 0x0f1d5c, alpha: 1, blur: 0, dx: 0, dy: 0.07 },
      ghostAlpha: 0.3,
    },
  },
  chocolat: {
    id: 'chocolat',
    name: 'Chocolat',
    description: 'Chocolat au lait et coulis de caramel.',
    chrome: '#EDA23C',
    game: {
      table: 0xc4906a,
      // Only a thin line shows where the picture goes.
      board: {
        fill: 0xc4906a,
        line: { color: 0xf0cfa6, alpha: 1, width: 0.03 },
      },
      shadow: { color: 0x7f4e2f, alpha: 1, blur: 0, dx: 0, dy: 0.06 },
      ghostAlpha: 0.3,
    },
  },
};

export const THEME_IDS = Object.keys(THEMES) as ThemeId[];

export function isThemeId(v: unknown): v is ThemeId {
  return typeof v === 'string' && v in THEMES;
}
