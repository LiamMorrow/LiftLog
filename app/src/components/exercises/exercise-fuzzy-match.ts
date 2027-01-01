const diacriticRegex = /[\u0300-\u036f]/g;
const separatorRegex = /[\s\-/,.()]+/;

function wordsOf(value: string) {
  return value.normalize('NFD').replace(diacriticRegex, '').toLowerCase().split(separatorRegex).filter(Boolean);
}

/** Whether one inserted, missing, wrong or swapped letter separates the two. */
function isOneTypoApart(a: string, b: string) {
  let i = 0;
  while (i < a.length && a[i] === b[i]) {
    i++;
  }
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    a.slice(i) === b.slice(i + 1) ||
    a.slice(i + 1) === b.slice(i) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
  );
}

/**
 * Whether each letter comes later in the same word as the one before, or starts a later word: `rdl`, `ohp`, `db`.
 * A vowel after the first letter means a word (`dips`), not an abbreviation.
 */
function isAbbreviationOf(queryWord: string, words: string[]) {
  return (
    /^[a-z][^\Waeiou]{1,3}$/.test(queryWord) &&
    new RegExp('(?:^| )' + queryWord.split('').join('(?:[^ ]*|.* )')).test(words.join(' '))
  );
}

function wordScore(queryWord: string, words: string[]) {
  if (words.includes(queryWord)) {
    return 4;
  }
  if (words.some((word) => word.startsWith(queryWord))) {
    return 3;
  }
  if (isAbbreviationOf(queryWord, words)) {
    return 2.5;
  }
  if (words.join('').includes(queryWord)) {
    return 2;
  }
  const isTypo = (word: string) =>
    isOneTypoApart(queryWord, word) || isOneTypoApart(queryWord, word.slice(0, queryWord.length));
  return queryWord.length >= 4 && words.some(isTypo) ? 1 : null;
}

/** Scores a name against a search whose words may come in any order. Null when a word is not in the name. */
export function fuzzyMatchScore(query: string, candidate: string) {
  const queryWords = wordsOf(query);
  const words = wordsOf(candidate);
  const queryText = queryWords.join(' ');
  const text = words.join(' ');
  if (!queryText) {
    return null;
  }

  const scores = queryWords.map((word) => wordScore(word, words));
  if (scores.includes(null)) {
    return null;
  }

  const average = scores.reduce<number>((sum, score) => sum + score!, 0) / scores.length;
  const exactBonus = text === queryText ? 1 : 0;
  const prefixBonus = text.startsWith(queryText) ? 1 : 0;
  return average + queryText.length / text.length + exactBonus + prefixBonus;
}
