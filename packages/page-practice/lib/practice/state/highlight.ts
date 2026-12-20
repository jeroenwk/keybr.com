import { Attr, type Char, type LineList } from "@keybr/textinput";

/**
 * Styles the characters to type, depending on whether they are in the current
 * sentence. The next sentence is the current one as soon as the last character
 * of the previous sentence is typed.
 */
export function highlightSentence(
  lines: LineList,
  pos: number,
  sentenceEnds: readonly number[],
): LineList {
  const end = sentenceEnds.find((end) => end > pos);
  if (end == null) {
    return lines;
  }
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
      return { ...char, cls: index <= end ? "current" : "later" };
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
