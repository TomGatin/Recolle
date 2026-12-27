// Self-hosted fonts for the themes, so the app needs no network.
// Only the files matching the unicode-range of the text on screen are fetched;
// the service worker precaches the Latin subsets (see vite.config.ts).
import '@fontsource-variable/archivo/wdth.css';
import '@fontsource-variable/familjen-grotesk/wght.css';
import '@fontsource-variable/gabarito/wght.css';
import '@fontsource/sansita/700.css';
import '@fontsource/sansita/900.css';
