import { LocalDate } from '@js-joda/core';
import { SharedSession } from '@liftlog/models/feed-models';
import { RemoteData } from '@liftlog/models/remote';
import { Session } from '@liftlog/models/session-models';
import { SharedSessionJSON } from '@liftlog/models/storage/versions/latest';
import { fromJsonBytes } from '@liftlog/models/utils/json-bytes';
import { Weight } from '@liftlog/models/weight';
import { describe, expect, it, vi } from 'vitest';
import { encryptAndShare } from '@/store/feed';
import { addSharedItemEffects } from '@/store/feed/shared-item-effects';
import { createAddEffectTestBed } from '@/utils/__test__/add-effect-testbed';

const bodyweight = new Weight(80, 'kilograms');

async function shareSession(settings: { publishBodyweight: boolean; showBodyweight: boolean }) {
  const signAndEncryptAsync = vi.fn<(payload: Uint8Array) => Promise<object>>(() => Promise.resolve({}));
  const testBed = createAddEffectTestBed({
    initialState: {
      settings: { showBodyweight: settings.showBodyweight },
      feed: {
        identity: RemoteData.success({
          id: 'me',
          password: 'password',
          rsaKeyPair: {},
          publishBodyweight: settings.publishBodyweight,
        }),
      },
    },
    services: {
      encryptionService: { generateAesKey: () => Promise.resolve({ value: new Uint8Array(32) }), signAndEncryptAsync },
      feedApiService: {
        postSharedItemAsync: () => Promise.resolve({ isSuccess: () => true, data: { id: 'shared' } }),
      },
      stringSharer: { share: vi.fn() },
    },
  });
  addSharedItemEffects(testBed.addEffect);

  const item = new SharedSession(Session.freeformSession(LocalDate.of(2026, 4, 10), bodyweight));
  await testBed.dispatchHandled(encryptAndShare({ item, title: 'Workout' }));

  const shared = fromJsonBytes<SharedSessionJSON>(signAndEncryptAsync.mock.calls[0]![0]);
  return SharedSession.fromJSON(shared).session;
}

describe('encryptAndShare', () => {
  it.each([
    { publishBodyweight: true, showBodyweight: true, expected: bodyweight },
    { publishBodyweight: false, showBodyweight: true, expected: undefined },
    { publishBodyweight: true, showBodyweight: false, expected: undefined },
  ])('shares bodyweight only when it is both tracked and published (%o)', async ({ expected, ...settings }) => {
    expect((await shareSession(settings)).bodyweight).toEqual(expected);
  });
});
