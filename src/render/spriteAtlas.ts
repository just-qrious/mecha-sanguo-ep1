/**
 * Approved HD Artbook Transparent PNG Sprite Atlas Loader & Lookup (M9).
 *
 * Preloads all 18 character/enemy sprites from `public/sprites/*.png` and provides
 * deterministic lookup with test override support. When an image is not yet loaded
 * (or during headless unit tests without DOM Image decoding), callers cleanly fall
 * back to procedural 32-bit sprites.
 */

import type { HeroTier, LeaderId } from '../game/gameTypes';

export type SpriteKey =
  | 'liubei_base'
  | 'liubei_mecha'
  | 'caocao_base'
  | 'caocao_mecha'
  | 'sunjian_base'
  | 'sunjian_mecha'
  | 'xiahoudun'
  | 'xiahouyuan'
  | 'guanyu'
  | 'zhangfei'
  | 'chengpu'
  | 'huanggai'
  | 'huaxiong'
  | 'lubu'
  | 'diaochan'
  | 'dongzhuo'
  | 'yellow_turban'
  | 'xiliang_shield';

export const SPRITE_MANIFEST: Readonly<Record<SpriteKey, string>> = Object.freeze({
  liubei_base: 'sprites/liubei_base.png',
  liubei_mecha: 'sprites/liubei_mecha.png',
  caocao_base: 'sprites/caocao_base.png',
  caocao_mecha: 'sprites/caocao_mecha.png',
  sunjian_base: 'sprites/sunjian_base.png',
  sunjian_mecha: 'sprites/sunjian_mecha.png',
  xiahoudun: 'sprites/xiahoudun.png',
  xiahouyuan: 'sprites/xiahouyuan.png',
  guanyu: 'sprites/guanyu.png',
  zhangfei: 'sprites/zhangfei.png',
  chengpu: 'sprites/chengpu.png',
  huanggai: 'sprites/huanggai.png',
  huaxiong: 'sprites/huaxiong.png',
  lubu: 'sprites/lubu.png',
  diaochan: 'sprites/diaochan.png',
  dongzhuo: 'sprites/dongzhuo.png',
  yellow_turban: 'sprites/yellow_turban.png',
  xiliang_shield: 'sprites/xiliang_shield.png',
} as const);

const SPRITE_KEYS = Object.keys(SPRITE_MANIFEST) as SpriteKey[];

const cachedSprites: Partial<Record<SpriteKey, HTMLImageElement>> = {};
let overrideSprites: Partial<Record<SpriteKey, HTMLImageElement | null>> | null = null;
let preloadStarted = false;

/** Map a leader ID and armor tier to its corresponding HD artbook sprite key. */
export function getSpriteKeyForHero(leaderId: LeaderId, tier: HeroTier): SpriteKey {
  return (tier === 1 ? `${leaderId}_base` : `${leaderId}_mecha`) as SpriteKey;
}

function isImageReady(img: HTMLImageElement | null | undefined): img is HTMLImageElement {
  return Boolean(img && img.complete && img.naturalWidth > 0);
}

/**
 * Safely preload all 18 HD transparent PNG sprites in browser environments.
 * Safe no-op if `Image` is unavailable (e.g., Node/SSR).
 */
export function preloadSpriteAtlas(baseUrl = '/'): void {
  if (preloadStarted || typeof Image === 'undefined') {
    return;
  }
  preloadStarted = true;

  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  for (let i = 0; i < SPRITE_KEYS.length; i++) {
    const key = SPRITE_KEYS[i];
    const img = new Image();
    img.decoding = 'async';
    img.src = `${normalizedBase}${SPRITE_MANIFEST[key]}`;
    cachedSprites[key] = img;
  }
}

/** Inject test overrides (or pass `null` to clear). */
export function setSpriteAtlasOverride(
  overrides: Partial<Record<SpriteKey, HTMLImageElement | null>> | null,
): void {
  overrideSprites = overrides;
}

/** Return the loaded HTMLImageElement for `key`, or `null` if not ready. */
export function getLoadedSprite(key: SpriteKey): HTMLImageElement | null {
  if (overrideSprites !== null && Object.prototype.hasOwnProperty.call(overrideSprites, key)) {
    const candidate = overrideSprites[key];
    return isImageReady(candidate) ? candidate : null;
  }
  const cached = cachedSprites[key];
  return isImageReady(cached) ? cached : null;
}
