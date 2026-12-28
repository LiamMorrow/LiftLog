import { RsaPublicKey } from '@liftlog/models/encryption-models';
import { base64UrlToUint8Array, uint8ArrayToBase64Url } from '@liftlog/models/utils/base64';

export interface PairingLink {
  deviceSyncId: string;
  publicKey: RsaPublicKey;
  /** Undefined for the built-in backend. */
  backendUrl: string | undefined;
}

export function toPairingUrl({ deviceSyncId, publicKey, backendUrl }: PairingLink): string {
  const key = uint8ArrayToBase64Url(publicKey.spkiPublicKeyBytes);
  const backend = backendUrl ? `&backend=${encodeURIComponent(backendUrl)}` : '';
  return `https://app.liftlog.online/device-sync/pair#id=${deviceSyncId}&key=${key}${backend}`;
}

export function fromPairingUrlFragment(fragment: string | undefined): PairingLink | undefined {
  const params = new URLSearchParams(fragment);
  const deviceSyncId = params.get('id');
  const spkiPublicKeyBytes = base64UrlToUint8Array(params.get('key') ?? '');
  if (!deviceSyncId || !spkiPublicKeyBytes?.length) {
    return undefined;
  }
  return { deviceSyncId, publicKey: { spkiPublicKeyBytes }, backendUrl: params.get('backend') ?? undefined };
}
