const abbreviation =
  /(?:^|[\s"'“‘«(])(?:Mr|Mrs|Ms|Dr|St|Prof|Jr|Sr|Mme|Mlle|Hr|Fr|Sra?|Dra?|\p{Lu})\.$/u;

/** Splits a text of a book, with dialogues and abbreviations, to sentences. */
export function splitProse(text: string): string[] {
  const sentences: string[] = [];
  let last = "";
  // A sentence does not start with a lowercase letter: “Go!” he said.
  for (const item of text.split(
    /(?<=[.!?…؟](?:[”’»"')\]]|\s»)*)\s+(?!»|[“‘«"'([]*\p{Ll})/u,
  )) {
    last = last === "" ? item : `${last} ${item}`;
    if (last !== "" && !abbreviation.test(last)) {
      sentences.push(last);
      last = "";
    }
  }
  if (last !== "") {
    sentences.push(last);
  }
  return sentences;
}

/**
 * Splits a sentence to the parts between the commas, semicolons and colons,
 * each with its punctuation.
 */
export function splitClauses(sentence: string): string[] {
  return sentence
    .split(/(?<=\p{L}[,;:]["'”’»)\]]*)\s+/u)
    .filter((clause) => clause !== "");
}

/**
 * Finds the last words of the sentences. Returns the indexes of these words in
 * the list of all words of the given paragraphs.
 *
 * @param toLessonText Removes the unused characters. This can remove the
 *                     punctuation, so the original text is needed here.
 * @param emptyLength How many words an empty paragraph has in the list.
 * @param split Splits a paragraph to sentences, or to smaller parts.
 */
export function findLastWords(
  paragraphs: readonly string[],
  toLessonText: (text: string) => string,
  emptyLength: number,
  split: (paragraph: string) => readonly string[] = splitProse,
): ReadonlySet<number> {
  const result = new Set<number>();
  let index = 0;
  for (const paragraph of paragraphs) {
    const start = index;
    for (const sentence of split(paragraph)) {
      const { length } = toLessonText(sentence)
        .split(/\s+/)
        .filter((word) => word !== "");
      if (length > 0) {
        index += length;
        result.add(index - 1);
      }
    }
    if (index === start && emptyLength > 0) {
      index += emptyLength;
      result.add(index - 1);
    }
  }
  return result;
}

/**
 * Finds the end positions of the sentences in a fragment, which has
 * consecutive words of a word list.
 */
export function findSentenceEnds(
  fragment: string,
  firstWord: number,
  numWords: number,
  lastWords: ReadonlySet<number>,
): number[] {
  const ends: number[] = [];
  const words = fragment.split(" ");
  let end = -1;
  words.forEach((word, index) => {
    end += [...word].length + 1;
    if (
      index === words.length - 1 ||
      lastWords.has((firstWord + index) % numWords)
    ) {
      ends.push(end);
    }
  });
  return ends;
}

/** Splits a paragraph to sentences, and these to clauses. */
export function splitProseClauses(paragraph: string): string[] {
  return splitProse(paragraph).flatMap(splitClauses);
}
