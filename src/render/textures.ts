// Textures made at start-up (no files): noise, cracks, bubbles and the floes the lake breaks into.
// Their pixels come from texgen.ts, made by workers while the game starts (texwork.ts) or here when needed.
import * as THREE from 'three';
import { texData, TEX_SIZE, type TexKind } from './texgen';

function tex(data: Uint8Array, n: number, aniso: number, mips = true): THREE.DataTexture {
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.generateMipmaps = mips;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

/**
 * One of the textures. Without `pixels` it is made now; with `pixels === null` it starts empty (all zero, the right
 * size) and setPixels fills it before anything is drawn.
 */
export function makeTexture(kind: TexKind, aniso: number, n = TEX_SIZE[kind], pixels?: Uint8Array | null): THREE.DataTexture {
  return tex(pixels ?? (pixels === null ? new Uint8Array(n * n * 4) : texData(kind, n)), n, aniso);
}

/** Put the finished pixels into a texture made empty. */
export function setPixels(t: THREE.DataTexture, pixels: Uint8Array): void {
  const data = t.image.data as Uint8Array;
  if (data.length !== pixels.length) throw new Error('texture size');
  data.set(pixels);
  t.needsUpdate = true;
}
