import { type WordList } from "@keybr/content";
import { filterText, type Keyboard } from "@keybr/keyboard";
import { type PhoneticModel } from "@keybr/phonetic-model";
import { randomSample, type RNGStream } from "@keybr/rand";
import { type Settings } from "@keybr/settings";
import { lockedClass, type StyledText } from "@keybr/textinput";
import { filterWordList } from "./dictionary.ts";
import { GuidedLesson } from "./guided.ts";
import { type LessonKey, type LessonKeys } from "./key.ts";
import { LetterSet, plainLetters } from "./letterset.ts";
import { lessonProps } from "./settings.ts";
import { splitSentences, type Stories, type StoryRequest } from "./stories.ts";
import { splitClauses } from "./text/sentences.ts";

/**
 * Little stories written by an AI model, with only the letters which are
 * unlocked in the guided lessons.
 */
export class AiLesson extends GuidedLesson {
  /**
   * How many words of the word list must be possible with the unlocked letters.
   *
   * With fewer words no meaningful sentences are possible. In English this is
   * reached with the first nine letters "eniarltos", which have some verbs and
   * function words (is, sees, tells, not, so, still, it, no one). With eight
   * letters there is not even "is". Other languages need nine to thirteen
   * letters, a few with a large alphabet need more.
   */
  static readonly minWords = 380;

  readonly #stories: Stories;
  readonly #words: WordList;
  #sentenceEnds: readonly number[] = [];
  #clauseEnds: readonly number[] = [];

  constructor(
    settings: Settings,
    keyboard: Keyboard,
    model: PhoneticModel,
    wordList: WordList,
    stories: Stories,
  ) {
    super(settings, keyboard, model, wordList);
    this.#stories = stories;
    this.#words = filterWordList(wordList, this.codePoints);
  }

  get stories(): Stories {
    return this.#stories;
  }

  /** A story needs all the letters that it can get. */
  protected override get canLockAgain(): boolean {
    return false;
  }

  get #plainAccents(): boolean {
    return this.settings.get(lessonProps.ai.plainAccents);
  }

  #findWords(letters: string): string[] {
    const set = new LetterSet({ letters, plainAccents: this.#plainAccents });
    return this.#words.filter((word) => set.hasAll(word));
  }

  /**
   * How many letters are unlocked, and how many are needed for a story.
   *
   * Fewer letters are needed if a story can have locked letters as well, and
   * no letters at all if it can have as many as any ordinary text has.
   */
  countLetters(lessonKeys: LessonKeys): {
    readonly unlocked: number;
    readonly needed: number;
  } {
    const maxLocked = this.settings.get(lessonProps.ai.maxLocked);
    const unlocked = lessonKeys.findIncludedKeys();
    const locked = lessonKeys.findExcludedKeys();
    let needed = unlocked.length;
    let letters = toLetters(unlocked);
    const total = frequency([...unlocked, ...locked]);
    while (locked.length > 0) {
      const ordinary = frequency(locked) / total;
      const minWords = AiLesson.minWords * (1 - maxLocked / ordinary);
      if (this.#findWords(letters).length >= minWords) {
        break;
      }
      letters += toLetters([locked.shift()!]);
      needed += 1;
    }
    return { unlocked: unlocked.length, needed };
  }

  makeRequest(lessonKeys: LessonKeys, rng: RNGStream): StoryRequest {
    const { settings } = this;
    const letters = toLetters(lessonKeys.findIncludedKeys());
    // The list is ordered by frequency. Take the most common words,
    // and some other words for variety.
    const all = this.#findWords(letters);
    const words = all.slice(0, 250);
    const rest = all.slice(250);
    if (rest.length > 0) {
      for (let i = 0; i < 100; i++) {
        words.push(randomSample(rest, rng));
      }
    }
    const focused = lessonKeys.findFocusedKey();
    return {
      server: settings.get(lessonProps.ai.server).id,
      model: settings.get(lessonProps.ai.model).id,
      effort: settings.get(lessonProps.ai.effort).id,
      language: this.model.language.id,
      size: settings.get(lessonProps.ai.size),
      letters,
      locked: toLetters(lessonKeys.findExcludedKeys()),
      maxLocked: settings.get(lessonProps.ai.maxLocked),
      age: settings.get(lessonProps.ai.age),
      themes: settings.get(lessonProps.ai.themes),
      focus: focused != null ? toLetters([focused]) : null,
      punctuation: !settings.get(lessonProps.ai.lettersOnly),
      plainAccents: this.#plainAccents,
      review: settings.get(lessonProps.ai.review),
      words: [...new Set(words)],
      previous: [],
    };
  }

  override get sentenceEnds(): readonly number[] {
    return this.settings.get(lessonProps.highlightSentence)
      ? this.#sentenceEnds
      : [];
  }

  override get clauseEnds(): readonly number[] {
    return this.settings.get(lessonProps.highlightSentence) &&
      this.settings.get(lessonProps.highlightClause)
      ? this.#clauseEnds
      : [];
  }

  /** Makes the text of a sentence of a lesson, which can be empty. */
  #toLessonSentence(
    sentence: string,
    codePoints: ReadonlySet<number>,
    isLocked: (char: string) => boolean,
  ): string {
    const { language } = this.model;
    let text = sentence;
    if (this.#plainAccents) {
      text = [...text].map((c) => (isLocked(c) ? plainLetters(c) : c)).join("");
    }
    // Lowercase first, a keyboard can have "é" but not "É".
    if (this.settings.get(lessonProps.ai.lowercase)) {
      text = language.lowerCase(text);
    }
    return filterText(text, codePoints)
      .split(/\s+/)
      .filter((word) => word !== "")
      .join(" ");
  }

  /**
   * Makes a lesson text from a story.
   * The letters that are still locked have their own style.
   */
  toLessonText(story: string, lessonKeys: LessonKeys): StyledText {
    return this.#toLessonText(splitSentences(story.normalize()), lessonKeys);
  }

  #toLessonText(
    sentences: readonly string[],
    lessonKeys: LessonKeys,
  ): StyledText {
    const { language } = this.model;
    // Every letter that is not unlocked, also if it is not in the lessons.
    const letterSet = new LetterSet({
      letters: toLetters(lessonKeys.findIncludedKeys()),
      plainAccents: false,
    });
    const isLocked = (char: string) =>
      letterSet.isLocked(language.lowerCase(char));
    const codePoints = new Set(this.codePoints);
    if (this.settings.get(lessonProps.ai.lettersOnly)) {
      for (const codePoint of codePoints) {
        if (!language.includes(codePoint)) {
          codePoints.delete(codePoint);
        }
      }
    }
    // The clauses are found in the story, where the punctuation still is.
    const words: string[] = [];
    const sentenceEnds: number[] = [];
    const clauseEnds: number[] = [];
    let end = -1;
    for (const sentence of sentences) {
      for (const clause of splitClauses(sentence.normalize())) {
        const text = this.#toLessonSentence(clause, codePoints, isLocked);
        if (text !== "") {
          words.push(text);
          clauseEnds.push((end += [...text].length + 1));
        }
      }
      if (clauseEnds.length > 0 && clauseEnds.at(-1) !== sentenceEnds.at(-1)) {
        sentenceEnds.push(clauseEnds.at(-1)!);
      }
    }
    this.#sentenceEnds = sentenceEnds;
    this.#clauseEnds = clauseEnds;
    const text = words.join(" ") || "...";
    const spans: { text: string; locked: boolean }[] = [];
    for (const char of text) {
      const locked = isLocked(char);
      const last = spans.at(-1);
      if (last?.locked === locked) {
        last.text += char;
      } else {
        spans.push({ text: char, locked });
      }
    }
    return spans.map(({ text, locked }) =>
      locked ? { text, cls: lockedClass } : text,
    );
  }

  /** How many words a lesson has, a story can be longer. */
  get #lessonWords(): number {
    return this.settings.get(lessonProps.ai.lessonSize);
  }

  /**
   * Returns the next part of the story. If there is no story to type yet, then
   * returns the text of a guided lesson, so that there is no need to wait.
   */
  override generate(lessonKeys: LessonKeys, rng: RNGStream): StyledText {
    const part = this.#stories.part(
      this.makeRequest(lessonKeys, rng),
      this.#lessonWords,
    );
    if (part != null) {
      return this.#toLessonText(part.sentences, lessonKeys);
    }
    this.#sentenceEnds = [];
    this.#clauseEnds = [];
    return super.generate(lessonKeys, rng);
  }

  override advance(): void {
    this.#stories.advance();
  }
}

function frequency(keys: readonly LessonKey[]): number {
  return keys.reduce((sum, { letter }) => sum + letter.f, 0);
}

function toLetters(keys: readonly LessonKey[]): string {
  return String.fromCodePoint(...keys.map(({ letter }) => letter.codePoint));
}
