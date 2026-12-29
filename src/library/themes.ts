/**
 * Themes of the library. Each one says what to ask every image source for;
 * the catalog script (scripts/build_catalog.ts) uses the queries and the app
 * shows the labels. A theme with no image is not shown.
 */
export interface LibraryTheme {
  id: string;
  label: string;
  /** Wikimedia Commons searches (no key needed), e.g. featured picture categories. */
  wikimedia: string[];
  /** Search words for Unsplash and Pexels (used when their keys are set). */
  query?: string;
}

export const LIBRARY_THEMES: LibraryTheme[] = [
  { id: 'animaux', label: 'Animaux', wikimedia: ['deepcat:"Featured pictures of animals"'], query: 'animals wildlife' },
  { id: 'paysages', label: 'Paysages', wikimedia: ['incategory:"Featured pictures of landscapes"', 'incategory:"Featured pictures of forests|Featured pictures of bodies of water|Featured pictures of islands"'], query: 'landscape nature' },
  { id: 'montagne', label: 'Montagne', wikimedia: ['incategory:"Featured pictures of mountains"'], query: 'mountains' },
  { id: 'mer', label: 'Mer et plages', wikimedia: ['incategory:"Featured pictures of beaches"'], query: 'beach sea' },
  { id: 'fleurs', label: 'Fleurs', wikimedia: ['incategory:"Featured pictures of flowers"'], query: 'flowers garden' },
  // Commons also calls dried dung, a fungus and a wax model "cake".
  { id: 'gateaux', label: 'Gâteaux', wikimedia: ['incategory:"Quality images" intitle:cake -dung -daldinia -wax'], query: 'cake pastry dessert' },
  { id: 'villes', label: 'Villes', wikimedia: ['incategory:"Featured pictures of cityscapes"'], query: 'city old town' },
  { id: 'tableaux', label: 'Tableaux', wikimedia: ['incategory:"Featured pictures of paintings from France|Featured pictures of paintings from the Netherlands|Featured pictures of paintings from Italy|Featured pictures of paintings from Japan|Featured pictures of paintings from Spain|Featured pictures of paintings from Belgium|Featured pictures of paintings from Austria|Featured pictures of paintings from Denmark"'] },
  { id: 'espace', label: 'Espace', wikimedia: ['incategory:"Featured pictures of galaxies|Featured pictures of nebulae|Featured pictures of aurora"'], query: 'galaxy nebula stars' },
];
