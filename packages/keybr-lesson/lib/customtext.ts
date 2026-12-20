import { filterText, type Keyboard } from "@keybr/keyboard";
import { type PhoneticModel } from "@keybr/phonetic-model";
import { type RNGStream } from "@keybr/rand";
import { type KeyStatsMap } from "@keybr/result";
import { type Settings } from "@keybr/settings";
import { LessonKeys } from "./key.ts";
import { Lesson } from "./lesson.ts";
import { lessonProps } from "./settings.ts";
import { Target } from "./target.ts";
import { generateFragment } from "./text/fragment.ts";
import { findLastWords, findSentenceEnds } from "./text/sentences.ts";
import { randomWords, uniqueWords, wordSequence } from "./text/words.ts";

export class CustomTextLesson extends Lesson {
  readonly wordList: readonly string[];
  wordIndex = 0;
  #lastWords: ReadonlySet<number> | null = null;
  #sentenceEnds: readonly number[] = [];

  constructor(settings: Settings, keyboard: Keyboard, model: PhoneticModel) {
    super(settings, keyboard, model);
    this.wordList = this.#getWordList();
  }

  override get letters() {
    return this.model.letters;
  }

  override update(keyStatsMap: KeyStatsMap) {
    return LessonKeys.includeAll(keyStatsMap, new Target(this.settings));
  }

  override generate(lessonKeys: LessonKeys, rng: RNGStream) {
    const { length } = this.wordList;
    const firstWord = this.wordIndex < length ? this.wordIndex : 0;
    const fragment = generateFragment(
      this.settings,
      this.#makeWordGenerator(rng),
    );
    this.#sentenceEnds =
      this.settings.get(lessonProps.highlightSentence) &&
      !this.settings.get(lessonProps.customText.randomize)
        ? findSentenceEnds(
            fragment,
            firstWord,
            length,
            (this.#lastWords ??= this.#findLastWords()),
          )
        : [];
    return fragment;
  }

  override get sentenceEnds() {
    return this.#sentenceEnds;
  }

  #findLastWords() {
    return findLastWords(
      this.settings.get(lessonProps.customText.content).split(/\n\s*\n/),
      this.#makeFilter(),
      /* emptyLength= */ 0,
    );
  }

  #makeWordGenerator(rng: RNGStream) {
    const randomize = this.settings.get(lessonProps.customText.randomize);
    if (randomize && this.wordList.length > 0) {
      return uniqueWords(randomWords(this.wordList, rng));
    } else {
      return wordSequence(this.wordList, this);
    }
  }

  #getWordList() {
    const content = this.settings.get(lessonProps.customText.content);
    return this.#makeFilter()(content).split(/\s+/);
  }

  #makeFilter() {
    const lettersOnly = this.settings.get(lessonProps.customText.lettersOnly);
    const lowercase = this.settings.get(lessonProps.customText.lowercase);
    const codePoints = new Set(this.codePoints);
    if (lettersOnly) {
      for (const codePoint of codePoints) {
        if (!this.model.language.includes(codePoint)) {
          codePoints.delete(codePoint);
        }
      }
    }
    return (content: string) => {
      let text = filterText(content, codePoints);
      if (lowercase) {
        text = this.model.language.lowerCase(text);
      }
      return text;
    };
  }
}
