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
  }

  has(char: string): boolean {
    return (
      this.#letters.has(char) ||
      (this.#plainAccents &&
        [...plainLetters(char)].every((c) => this.#letters.has(c)))
    );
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
