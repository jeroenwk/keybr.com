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
 * Finds the last words of the sentences. Returns the indexes of these words in
 * the list of all words of the given paragraphs.
 *
 * @param toLessonText Removes the unused characters. This can remove the
 *                     punctuation, so the original text is needed here.
 * @param emptyLength How many words an empty paragraph has in the list.
 */
export function findLastWords(
  paragraphs: readonly string[],
  toLessonText: (text: string) => string,
  emptyLength: number,
): ReadonlySet<number> {
  const result = new Set<number>();
  let index = 0;
  for (const paragraph of paragraphs) {
    const start = index;
    for (const sentence of splitProse(paragraph)) {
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
