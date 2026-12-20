/** Removes the accents from Latin and Greek letters, "é" to "e", "œ" to "oe". */
export function plainLetters(char: string): string {
  switch (char) {
    case "œ":
      return "oe";
    case "Œ":
      return "Oe";
    case "æ":
      return "ae";
    case "Æ":
      return "Ae";
  }
  return /[\p{Script=Latin}\p{Script=Greek}]/u.test(char)
    ? char.normalize("NFD").replace(/\p{M}/gu, "")
    : char;
}

/** The lowercase letters that can be used in a story. */
export class LetterSet {
  readonly #letters: Set<string>;
  readonly #plainAccents: boolean;
  readonly #pattern: RegExp;

  constructor({
    letters,
    plainAccents,
  }: {
    readonly letters: string;
    /** Whether an accented letter can be replaced with a plain one. */
    readonly plainAccents: boolean;
  }) {
    this.#letters = new Set(letters);
    this.#plainAccents = plainAccents;
    // The marks are separate letters in some languages only.
    this.#pattern = /\p{M}/u.test(letters) ? /[\p{L}\p{M}]/u : /\p{L}/u;
  }

  has(char: string): boolean {
    return (
      this.#letters.has(char) ||
      (this.#plainAccents &&
        [...plainLetters(char)].every((c) => this.#letters.has(c)))
    );
  }

  /** Whether it is a letter, but not one of this set. */
  isLocked(char: string): boolean {
    return !this.has(char) && this.#pattern.test(char);
  }

  /** The number of locked letters relative to all letters, from 0 to 1. */
  lockedShare(text: string): number {
    let total = 0;
    let locked = 0;
    for (const char of text) {
      if (this.isLocked(char)) {
        locked += 1;
        total += 1;
      } else if (this.#pattern.test(char)) {
        total += 1;
      }
    }
    return total > 0 ? locked / total : 0;
  }

  hasAll(word: string): boolean {
    for (const char of word) {
      if (!this.has(char)) {
        return false;
      }
    }
    return true;
  }
}
