export function toBase64(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64');
}

/**
 * Base64 decoding accepts far more than it should, so anything that does not re-encode to what came
 * in is reported as not base64 rather than silently mangled. Padding is not compared.
 */
export function fromBase64(base64: string): string | undefined {
  const decoded = Buffer.from(base64, 'base64').toString('utf8');
  const unpadded = (text: string) => text.replace(/=+$/, '');
  return unpadded(toBase64(decoded)) === unpadded(base64) ? decoded : undefined;
}

export function uint8ArrayToBase64(value: Uint8Array): string {
  return Buffer.from(value).toString('base64');
}

export function base64ToUint8Array(value: string): Uint8Array {
  const binaryString = atob(value);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

export function uint8ArrayToBase64Url(value: Uint8Array): string {
  return uint8ArrayToBase64(value).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlToUint8Array(value: string): Uint8Array | undefined {
  if (!/^[A-Za-z0-9_-]*$/.test(value) || value.length % 4 === 1) {
    return undefined;
  }
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  return base64ToUint8Array(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
}
