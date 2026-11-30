/**
 * The demo build (`npm run demo`, and the GitHub Pages site) runs entirely in the
 * browser with sample features. The live build talks to the API server in
 * `server/`, which holds the Anthropic and ElevenLabs keys.
 */
export const DEMO = import.meta.env.VITE_DEMO === 'true';
