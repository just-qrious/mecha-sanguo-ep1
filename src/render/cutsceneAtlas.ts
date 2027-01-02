/**
 * Full-Page Color Manga Cutscene Atlas Loader & Lookup.
 *
 * Preloads the 8 color comic pages from `public/cutscenes/*.jpg` and provides
 * deterministic lookup with test override support. When an image is not yet loaded
 * (or during headless unit tests without DOM Image decoding), callers cleanly fall
 * back to the procedural Canvas 2D manga renderer.
 */

export type CutsceneImageKey =
  | 'wei_intro'
  | 'wei_clear'
  | 'wu_intro'
  | 'wu_clear'
  | 'shu_intro'
  | 'shu_clear'
  | 'luoyang_intro'
  | 'victory_true';

export const CUTSCENE_IMAGE_MANIFEST: Readonly<Record<CutsceneImageKey, string>> = Object.freeze({
  wei_intro: 'cutscenes/wei_intro.jpg',
  wei_clear: 'cutscenes/wei_clear.jpg',
  wu_intro: 'cutscenes/wu_intro.jpg',
  wu_clear: 'cutscenes/wu_clear.jpg',
  shu_intro: 'cutscenes/shu_intro.jpg',
  shu_clear: 'cutscenes/shu_clear.jpg',
  luoyang_intro: 'cutscenes/luoyang_intro.jpg',
  victory_true: 'cutscenes/victory_true.jpg',
} as const);

const CUTSCENE_IMAGE_KEYS = Object.keys(CUTSCENE_IMAGE_MANIFEST) as CutsceneImageKey[];

const cachedImages: Partial<Record<CutsceneImageKey, HTMLImageElement>> = {};
let overrideImages: Partial<Record<CutsceneImageKey, HTMLImageElement | null>> | null = null;
let preloadStarted = false;

function isImageReady(img: HTMLImageElement | null | undefined): img is HTMLImageElement {
  return Boolean(img && img.complete && img.naturalWidth > 0);
}

/**
 * Safely preload all 8 full-page color manga cutscene images in browser environments.
 * Safe no-op if `Image` is unavailable (e.g., Node/SSR).
 */
export function preloadCutsceneAtlas(baseUrl = '/'): void {
  if (preloadStarted || typeof Image === 'undefined') {
    return;
  }
  preloadStarted = true;

  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  for (let i = 0; i < CUTSCENE_IMAGE_KEYS.length; i++) {
    const key = CUTSCENE_IMAGE_KEYS[i];
    const img = new Image();
    img.decoding = 'async';
    img.src = `${normalizedBase}${CUTSCENE_IMAGE_MANIFEST[key]}`;
    cachedImages[key] = img;
  }
}

/** Inject test overrides (or pass `null` to clear). */
export function setCutsceneAtlasOverride(
  overrides: Partial<Record<CutsceneImageKey, HTMLImageElement | null>> | null,
): void {
  overrideImages = overrides;
}

/** Return the loaded HTMLImageElement for `key`, or `null` if not ready. */
export function getLoadedCutsceneImage(key: CutsceneImageKey): HTMLImageElement | null {
  if (overrideImages !== null && Object.prototype.hasOwnProperty.call(overrideImages, key)) {
    const candidate = overrideImages[key];
    return isImageReady(candidate) ? candidate : null;
  }
  const cached = cachedImages[key];
  return isImageReady(cached) ? cached : null;
}
