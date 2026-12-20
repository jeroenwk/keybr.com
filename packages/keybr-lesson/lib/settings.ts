import { Syntax } from "@keybr/code";
import { Book } from "@keybr/content";
import {
  booleanProp,
  flagsProp,
  itemProp,
  numberProp,
  stringProp,
} from "@keybr/settings";
import { AiEffort, AiModel, AiServer, storyThemes } from "./aioptions.ts";
import { LessonType } from "./lessontype.ts";

export const lessonProps = {
  type: itemProp("lesson.type", LessonType.ALL, LessonType.GUIDED),
  length: numberProp("lesson.length", 0, { min: 0, max: 1 }),
  guided: {
    naturalWords: booleanProp("lesson.guided.naturalWords", true),
    keyboardOrder: booleanProp("lesson.guided.keyboardOrder", false),
    alphabetSize: numberProp("lesson.guided.alphabetSize", 0, {
      min: 0,
      max: 1,
    }),
    recoverKeys: booleanProp("lesson.guided.recoverKeys", false),
  } as const,
  wordList: {
    wordListSize: numberProp("lesson.wordList.wordListSize", 1000, {
      min: 10,
      max: 1000,
    }),
    longWordsOnly: booleanProp("lesson.wordList.longWordsOnly", false),
  } as const,
  books: {
    book: itemProp("lesson.books.book", Book.ALL, Book.EN_ALICE_WONDERLAND),
    paragraphIndex: numberProp("lesson.books.paragraphIndex", 0, {
      min: 0,
      max: 1000,
    }),
    lettersOnly: booleanProp("lesson.books.lettersOnly", false),
    lowercase: booleanProp("lesson.books.lowercase", false),
  },
  customText: {
    content: stringProp(
      "lesson.customText.content",
      "The quick brown fox jumps over the lazy dog.",
      { maxLength: 10_000 },
    ),
    lettersOnly: booleanProp("lesson.customText.lettersOnly", true),
    lowercase: booleanProp("lesson.customText.lowercase", true),
    randomize: booleanProp("lesson.customText.randomize", false),
  } as const,
  numbers: {
    benford: booleanProp("lesson.numbers.benford", true),
  } as const,
  code: {
    syntax: itemProp("lesson.code.syntax", Syntax.ALL, Syntax.HTML),
    flags: flagsProp("lesson.code.flags", Syntax.FLAGS),
  } as const,
  ai: {
    server: itemProp("lesson.ai.server", AiServer.ALL, AiServer.ZAI_CODING),
    model: itemProp("lesson.ai.model", AiModel.ALL, AiModel.GLM_5_4),
    effort: itemProp("lesson.ai.effort", AiEffort.ALL, AiEffort.LOW),
    size: numberProp("lesson.ai.size", 40, { min: 20, max: 1000 }),
    lessonSize: numberProp("lesson.ai.lessonSize", 40, { min: 10, max: 1000 }),
    maxLocked: numberProp("lesson.ai.maxLocked", 0, { min: 0, max: 0.5 }),
    age: numberProp("lesson.ai.age", 30, { min: 4, max: 99 }),
    themes: flagsProp("lesson.ai.themes", storyThemes, []),
    lettersOnly: booleanProp("lesson.ai.lettersOnly", true),
    lowercase: booleanProp("lesson.ai.lowercase", true),
    plainAccents: booleanProp("lesson.ai.plainAccents", false),
    review: booleanProp("lesson.ai.review", true),
  } as const,
  capitals: numberProp("lesson.capitals", 0, { min: 0, max: 1 }),
  punctuators: numberProp("lesson.punctuators", 0, { min: 0, max: 1 }),
  repeatWords: numberProp("lesson.repeatWords", 1, { min: 1, max: 10 }),
  targetSpeed: numberProp("lesson.targetSpeed", 175, { min: 75, max: 750 }),
  dailyGoal: numberProp("lesson.dailyGoal", 30, { min: 0, max: 120 }),
  highlightSentence: booleanProp("lesson.highlightSentence", true),
  highlightClause: booleanProp("lesson.highlightClause", true),
  chronometer: booleanProp("lesson.chronometer", false),
} as const;
