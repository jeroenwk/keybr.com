import { Attr, type Char, type LineList } from "@keybr/textinput";

/**
 * Styles the characters to type, depending on whether they are in the current
 * sentence. The next sentence is the current one as soon as the last character
 * of the previous sentence is typed.
 *
 * Within the current sentence, the part up to the next comma (the clause) is
 * the "current" one, the rest of the sentence is "sentence".
 */
export function highlightSentence(
  lines: LineList,
  pos: number,
  sentenceEnds: readonly number[],
  clauseEnds: readonly number[] = [],
): LineList {
  const end = sentenceEnds.find((end) => end > pos);
  if (end == null) {
    return lines;
  }
  const clauseEnd = Math.min(end, clauseEnds.find((end) => end > pos) ?? end);
  let index = 0; // Position in the text, without the garbage.
  const highlight = (char: Char): Char => {
    const { codePoint, attrs, cls } = char;
    if (attrs === Attr.Garbage) {
      return char;
    }
    index += 1;
    if (
      (attrs === Attr.Normal || attrs === Attr.Cursor) &&
      codePoint > 0x0020 &&
      cls == null
    ) {
      return {
        ...char,
        cls:
          index <= clauseEnd ? "current" : index <= end ? "sentence" : "later",
      };
    }
    return char;
  };
  return {
    ...lines,
    lines: lines.lines.map((line) => ({
      ...line,
      chars: line.chars.map(highlight),
    })),
  };
}
