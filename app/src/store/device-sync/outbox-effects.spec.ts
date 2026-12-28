import { flushDeviceSyncOutbox, sendDeviceSyncChanges } from '@/store/device-sync';
import { addOutboxEffects } from '@/store/device-sync/outbox-effects';
import { createAddEffectTestBed } from '@/utils/__test__/add-effect-testbed';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('sending changes with live sync on', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('sends 250 ms after the first change, even if there are more changes', async () => {
    const testBed = createAddEffectTestBed({ initialState: { settings: { liveSyncEnabled: true } } });
    addOutboxEffects(testBed.addEffect);

    void testBed.dispatchHandled(sendDeviceSyncChanges());
    await vi.advanceTimersByTimeAsync(200);
    void testBed.dispatchHandled(sendDeviceSyncChanges());
    expect(testBed.dispatchedActions).toEqual([]);

    await vi.advanceTimersByTimeAsync(50);
    expect(testBed.dispatchedActions).toEqual([flushDeviceSyncOutbox()]);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(testBed.dispatchedActions).toEqual([flushDeviceSyncOutbox()]);
  });
});
