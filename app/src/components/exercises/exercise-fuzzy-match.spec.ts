import { describe, expect, it } from 'vitest';
import { fuzzyMatchScore } from './exercise-fuzzy-match';

describe('fuzzyMatchScore', () => {
  it('matches initials', () => {
    expect(fuzzyMatchScore('bpr', 'Bench Press Rows')).not.toBeNull();
  });

  it.each([
    ['press bench', 'Bench Press'],
    ['bench dumb', 'Dumbbell Bench Press'],
    ['benhc press', 'Bench Press'],
    ['dumbell', 'Dumbbell Bench Press'],
    ['pull up', 'Pullups'],
    ['pullup', 'Weighted Pull-Ups'],
  ])('finds "%s" in "%s"', (query, name) => {
    expect(fuzzyMatchScore(query, name)).not.toBeNull();
  });

  it('rejects letters scattered across unrelated words', () => {
    expect(fuzzyMatchScore('rdl', 'Jogging, Treadmill')).toBeNull();
  });

  it('prefers exact matches over fuzzy ones', () => {
    const exact = fuzzyMatchScore('press', 'press');
    const fuzzy = fuzzyMatchScore('press', 'Bench Press');

    expect(exact).not.toBeNull();
    expect(fuzzy).not.toBeNull();
    expect(exact!).toBeGreaterThan(fuzzy!);
  });

  it('prefers prefix matches over fuzzy ones', () => {
    const inner = fuzzyMatchScore('press', 'Bench press');
    const prefix = fuzzyMatchScore('bench', 'Bench Press');

    expect(prefix!).toBeGreaterThan(inner!);
  });

  it('rejects strings that do not contain the query letters in order', () => {
    expect(fuzzyMatchScore('abc', 'cab')).toBeNull();
  });

  it('ignores accents when matching', () => {
    expect(fuzzyMatchScore('epee', 'Épée')).not.toBeNull();
  });
});
