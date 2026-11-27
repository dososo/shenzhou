import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { webpSize } from '../../scripts/lib/webp.mjs';

/** `n` as `bytes` little-endian bytes */
const le = (n: number, bytes: number) => Array.from({ length: bytes }, (_, i) => (n >>> (8 * i)) & 0xff);
/** A RIFF/WEBP container holding one chunk header and `body`, padded to the 30 bytes the reader needs. */
const webp = (chunk: string, body: number[]) => {
  const b = new Uint8Array(Math.max(30, 20 + body.length));
  const put = (s: string, o: number) => [...s].forEach((c, i) => (b[o + i] = c.charCodeAt(0)));
  put('RIFF', 0);
  b.set(le(b.length - 8, 4), 4);
  put('WEBP', 8);
  put(chunk, 12);
  b.set(le(body.length, 4), 16);
  b.set(body, 20);
  return b;
};

describe('webpSize', () => {
  it('reads the canvas of an extended (VP8X) file', () => {
    expect(webpSize(webp('VP8X', [0x10, 0, 0, 0, ...le(2047, 3), ...le(1023, 3)]))).toEqual({ w: 2048, h: 1024 });
  });
  it('reads a lossless (VP8L) header, and needs its signature byte', () => {
    const bits = (640 - 1) | ((480 - 1) << 14);
    expect(webpSize(webp('VP8L', [0x2f, ...le(bits, 4)]))).toEqual({ w: 640, h: 480 });
    expect(webpSize(webp('VP8L', [0x00, ...le(bits, 4)]))).toBeNull();
  });
  it('reads a lossy (VP8) key frame', () => {
    expect(webpSize(webp('VP8 ', [0, 0, 0, 0x9d, 0x01, 0x2a, ...le(4096, 2), ...le(2048, 2)]))).toEqual({ w: 4096, h: 2048 });
  });
  it('rejects a lossy frame without the start code, and files that are not WebP', () => {
    expect(webpSize(webp('VP8 ', [0, 0, 0, 0, 0, 0, ...le(16, 2), ...le(16, 2)]))).toBeNull();
    expect(webpSize(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(30).fill(0)]))).toBeNull();
    expect(webpSize(new Uint8Array(8))).toBeNull();
  });
  it('matches the sizes recorded for the shipped Earth textures', () => {
    expect(webpSize(readFileSync('public/tex/earth-day.webp'))).toEqual({ w: 4096, h: 2048 });
    expect(webpSize(readFileSync('public/tex/earth-clouds.webp'))).toEqual({ w: 2048, h: 1024 });
  });
});
