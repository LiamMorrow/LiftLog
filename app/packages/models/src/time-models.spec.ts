import { LocalDate } from '@js-joda/core';
import { describe, expect, it } from 'vitest';
import { lastDays } from './time-models';

describe('lastDays', () => {
  it('covers exactly that many days, today included', () => {
    const range = lastDays(7, LocalDate.of(2024, 6, 30));

    expect(range.from.toString()).toBe('2024-06-24');
    expect(range.to.toString()).toBe('2024-06-30');
  });
});
