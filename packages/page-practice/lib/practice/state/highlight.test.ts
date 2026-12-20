import { test } from "node:test";
import { type StyledText, TextInput } from "@keybr/textinput";
import { equal } from "rich-assert";
import { highlightSentence } from "./highlight.ts";

function render(textInput: TextInput, ends: readonly number[]): string {
  return highlightSentence(textInput.lines, textInput.pos, ends)
    .lines.flatMap(({ chars }) => chars)
    .map(({ codePoint, cls }) => {
      const char = String.fromCodePoint(codePoint);
      switch (cls) {
        case "current":
          return char.toUpperCase();
        case "locked":
          return "#";
        default:
          return cls === "later" ? char : codePoint === 0x0020 ? "_" : ".";
      }
    })
    .join("");
}

test("highlight the current sentence", () => {
  const text: StyledText = ["ab c", { text: "d", cls: "locked" }, " ef gh"];
  const textInput = new TextInput(text, {
    stopOnError: false,
    forgiveErrors: false,
    spaceSkipsWords: false,
  });
  const ends = [5, 8, 11];
  const type = (text: string) => {
    for (const char of text) {
      textInput.appendChar(0, char.codePointAt(0)!, 0);
    }
  };

  equal(render(textInput, ends), "AB_C#_ef_gh");
  type("ab ");
  equal(render(textInput, ends), ".._C#_ef_gh");
  type("cx");
  equal(render(textInput, ends), ".._..#_ef_gh"); // With garbage.
  textInput.clearChar();
  type("d");
  equal(render(textInput, ends), ".._.#_EF_gh"); // Before the space.
  type(" ef");
  equal(render(textInput, ends), ".._.#_.._GH");
  type(" gh");
  equal(render(textInput, ends), ".._.#_.._..");
  textInput.reset();
  equal(render(textInput, []), ".._.#_.._..");
});
