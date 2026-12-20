import { test } from "node:test";
import { deepEqual } from "rich-assert";
import {
  findLastWords,
  findSentenceEnds,
  splitClauses,
  splitProse,
  splitProseClauses,
} from "./sentences.ts";

test("split prose", () => {
  deepEqual(
    splitProse(
      "Mr. Utterson went out. “Where to?” asked J. Doe. “Home!” “Oh… yes.” He left",
    ),
    [
      "Mr. Utterson went out.",
      "“Where to?” asked J. Doe.",
      "“Home!”",
      "“Oh… yes.”",
      "He left",
    ],
  );
  deepEqual(
    splitProse(
      "« Où est M. Dupont ? » dit-elle. « Non ! » Élise rit. À demain !",
    ),
    [
      "« Où est M. Dupont ? » dit-elle.",
      "« Non ! »",
      "Élise rit.",
      "À demain !",
    ],
  );
  deepEqual(splitProse(""), []);
});

test("find the sentences of a fragment", () => {
  const lastWords = findLastWords(
    ["A b. C!", "12", "D e f."],
    (text) => text.toLowerCase().replace(/[^a-z ]/g, ""),
    1,
  );
  deepEqual([...lastWords], [1, 2, 3, 6]);
  deepEqual(findSentenceEnds("a b c", 0, 7, lastWords), [3, 5]);
  deepEqual(findSentenceEnds("e f a b c", 5, 7, lastWords), [3, 7, 9]);
  deepEqual(findSentenceEnds("d e", 4, 7, lastWords), [3]);
});

test("split clauses", () => {
  deepEqual(splitClauses("Oui, il part; elle reste: «Non», dit-il."), [
    "Oui,",
    "il part;",
    "elle reste:",
    "«Non», dit-il.",
  ]);
  deepEqual(splitClauses('He said "go," and left.'), [
    'He said "go,"',
    "and left.",
  ]);
  deepEqual(splitClauses("1,5 kg, 12:30"), ["1,5 kg,", "12:30"]);
  deepEqual(splitClauses("No commas here."), ["No commas here."]);
  deepEqual(splitProseClauses("One, two. Three, four."), [
    "One,",
    "two.",
    "Three,",
    "four.",
  ]);
});
