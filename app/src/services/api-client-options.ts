import { selectBackendForFeature } from '@/store/backends';
import type { RootState } from '@/store/store';
import { BackendFeature } from '@liftlog/models/backend';
import type { ApiClientOptions } from '@liftlog/sync/api/api-client';
import { fetch } from 'expo/fetch';

/** Thrown when a feature has no usable backend - unhydrated, or pointed somewhere that does not serve the feature. */
export class NoBackendError extends Error {
  constructor(feature: BackendFeature) {
    super(`No backend is configured for ${feature}`);
  }
}

/** Sends the requests of an API client to the backend of the feature. */
export function createApiClientOptions(getState: () => RootState, feature: BackendFeature): ApiClientOptions {
  return {
    fetch: (url, options) => fetch(url, options),
    getTarget: () => {
      const backend = selectBackendForFeature(getState(), feature);
      if (!backend) {
        throw new NoBackendError(feature);
      }
      return backend;
    },
  };
}
