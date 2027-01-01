import { AesKey } from '@liftlog/models/encryption-models';
import { fromSharedItemJSON, SharedItem } from '@liftlog/models/feed-models';
import { RemoteData } from '@liftlog/models/remote';
import { AnyVersionSharedItemJSON } from '@liftlog/models/storage/versions/any';
import { sharedItemMigrations } from '@liftlog/models/storage/versions/migrations';
import { fromJsonBytes, toJsonBytes } from '@liftlog/models/utils/json-bytes';
import { encryptAndShare, feedApiError, fetchSharedItem, setSharedItem } from '@/store/feed';
import { AddEffectFn } from '@/store/store';
import { createAndStoreFeedIdentity } from '@/store/feed/create-feed-identity';
import { toSharedItemKeyFragment } from '@/utils/shared-item-key';

function withoutBodyweight(item: SharedItem): SharedItem {
  return item.type === 'SharedSession' ? item.with({ session: item.session.with({ bodyweight: undefined }) }) : item;
}

export function addSharedItemEffects(addEffect: AddEffectFn) {
  addEffect(
    encryptAndShare,
    async (
      action,
      {
        cancelActiveListeners,
        getState,
        dispatch,
        extra: { encryptionService, feedApiService, feedIdentityService, stringSharer },
      },
    ) => {
      cancelActiveListeners();
      const identity =
        getState().feed.identity.unwrapOr(undefined) ??
        (await createAndStoreFeedIdentity(
          { ...action, payload: { ...action.payload, fromUserAction: true } },
          { name: undefined, publishBodyweight: false, publishWorkouts: false },
          { dispatch, getState, feedIdentityService },
        ));
      if (!identity) {
        return;
      }

      const aesKey = await encryptionService.generateAesKey('AES-GCM');
      const publishBodyweight = identity.publishBodyweight && getState().settings.showBodyweight;
      const item = publishBodyweight ? action.payload.item : withoutBodyweight(action.payload.item);
      const payload = item.toJSON();
      const payloadBytes = toJsonBytes(payload);

      const encrypted = await encryptionService.signAndEncryptAsync(
        payloadBytes,
        aesKey,
        identity.rsaKeyPair.privateKey,
      );

      const result = await feedApiService.postSharedItemAsync({
        userId: identity.id,
        password: identity.password,
        encryptedPayload: encrypted,
        expiry: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString(),
      });

      if (!result.isSuccess()) {
        dispatch(
          feedApiError({
            messageKey: 'feed.error.share_item.message',
            error: result.error!,
            action: {
              ...action,
              payload: { ...action.payload, fromUserAction: true },
            },
          }),
        );
        return;
      }

      await stringSharer.share(getShareUrl(result.data.id, aesKey), action.payload.title);
    },
  );

  addEffect(fetchSharedItem, async (a, { dispatch, extra: { feedApiService, encryptionService }, onFail }) => {
    onFail(() => {
      dispatch(setSharedItem(RemoteData.error('Could not read shared item. Please update LiftLog.')));
    });
    dispatch(setSharedItem(RemoteData.loading()));
    const shared = await feedApiService.getSharedItemAsync(a.payload.id);
    if (!shared.isSuccess()) {
      dispatch(setSharedItem(RemoteData.error(shared.error)));
      return;
    }
    const { encryptedPayload, rsaPublicKey } = shared.data;
    const { key: aesKey } = a.payload;

    const decryptedBytes = await encryptionService.decryptAndVerifyAsync(encryptedPayload, aesKey, rsaPublicKey);
    const sharedItemDao = fromJsonBytes<AnyVersionSharedItemJSON>(decryptedBytes);
    const sharedItem = fromSharedItemJSON(sharedItemMigrations.migrate(sharedItemDao));

    dispatch(setSharedItem(RemoteData.success(sharedItem)));
  });
}

function getShareUrl(sharedItemId: string, aesKey: AesKey) {
  return `https://app.liftlog.online/feed/shared-item/${sharedItemId}#${toSharedItemKeyFragment(aesKey)}`;
}
