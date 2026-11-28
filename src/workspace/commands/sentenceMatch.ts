//@ backend dafny
/*
 * Pure greedy entity matching over tokenised words (workspace/commands/sentence.ts).
 * Proved with LemmaScript: loop strictly advances (every matched entity has
 * >= 1 word), every matched index is valid, beforeVerb tracks whether any verb
 * word preceded the match, and filler words never enter the verb list.
 */

export interface WordMatcher {
  words: string[];
}

export interface MatchedEntity {
  entityIndex: number;
  beforeVerb: boolean;
}

export interface SentenceScan {
  matches: MatchedEntity[];
  verb: string[];
  lastIsName: boolean;
}

function isFillerWord(word: string): boolean {
  //@ verify
  return (
    word === "a" ||
    word === "an" ||
    word === "at" ||
    word === "on" ||
    word === "the" ||
    word === "to" ||
    word === "with"
  );
}

function matchesAt(words: readonly string[], start: number, target: readonly string[]): boolean {
  //@ verify
  //@ requires 0 <= start && start <= words.length
  //@ ensures \result ==> target.length > 0 && start + target.length <= words.length
  if (target.length === 0 || start + target.length > words.length) return false;
  let k = 0;
  while (k < target.length) {
    //@ invariant 0 <= k && k <= target.length
    //@ decreases target.length - k
    if (words[start + k] !== target[k]) return false;
    k++;
  }
  return true;
}

function findMatchingEntity(
  words: readonly string[],
  start: number,
  entities: readonly WordMatcher[],
): number {
  //@ verify
  //@ requires 0 <= start && start <= words.length
  //@ ensures \result === -1 || (0 <= \result && \result < entities.length && entities[\result].words.length > 0 && start + entities[\result].words.length <= words.length)
  let i = 0;
  while (i < entities.length) {
    //@ invariant 0 <= i && i <= entities.length
    //@ decreases entities.length - i
    if (matchesAt(words, start, entities[i]!.words)) return i;
    i++;
  }
  return -1;
}

/**
 * Scan `words` greedily against `entities` (already ordered longest-first).
 */
export function scanSentenceWords(
  words: readonly string[],
  entities: readonly WordMatcher[],
): SentenceScan {
  //@ verify
  //@ ensures forall(i, 0 <= i && i < \result.matches.length ==> 0 <= \result.matches[i].entityIndex && \result.matches[i].entityIndex < entities.length)
  //@ ensures forall(i, 0 <= i && i < \result.verb.length ==> !isFillerWord(\result.verb[i]))
  //@ ensures \result.verb.length === 0 ==> forall(i, 0 <= i && i < \result.matches.length ==> \result.matches[i].beforeVerb)
  let matches: MatchedEntity[] = [];
  let verb: string[] = [];
  let lastIsName = false;
  let index = 0;
  while (index < words.length) {
    //@ invariant 0 <= index && index <= words.length
    //@ invariant forall(k, 0 <= k && k < matches.length ==> 0 <= matches[k].entityIndex && matches[k].entityIndex < entities.length)
    //@ invariant forall(k, 0 <= k && k < verb.length ==> !isFillerWord(verb[k]))
    //@ invariant verb.length === 0 ==> forall(k, 0 <= k && k < matches.length ==> matches[k].beforeVerb)
    //@ decreases words.length - index
    const found = findMatchingEntity(words, index, entities);
    if (found === -1) {
      const word = words[index]!;
      if (!isFillerWord(word)) verb = [...verb, word];
      index++;
      lastIsName = false;
    } else {
      matches = [...matches, { entityIndex: found, beforeVerb: verb.length === 0 }];
      index += entities[found]!.words.length;
      lastIsName = true;
    }
  }
  return { matches, verb, lastIsName };
}
