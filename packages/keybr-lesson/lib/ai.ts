import { type WordList } from "@keybr/content";
import { filterText, type Keyboard } from "@keybr/keyboard";
import { type PhoneticModel } from "@keybr/phonetic-model";
import { randomSample, type RNGStream } from "@keybr/rand";
import { type Settings } from "@keybr/settings";
import { type StyledText } from "@keybr/textinput";
import { filterWordList } from "./dictionary.ts";
import { GuidedLesson } from "./guided.ts";
import { type LessonKey, type LessonKeys } from "./key.ts";
import { LetterSet, plainLetters } from "./letterset.ts";
import { lessonProps } from "./settings.ts";
import { type Stories, type StoryRequest } from "./stories.ts";

/**
 * Little stories written by an AI model, with only the letters which are
 * unlocked in the guided lessons.
 */
export class AiLesson extends GuidedLesson {
  /**
   * How many words of the word list must be possible with the unlocked letters.
   *
   * With fewer words no meaningful sentences are possible. In English this is
   * reached with the first ten letters "eniarltosu", which have many verbs and
   * function words (is, are, was not, so, still, until, our, us). With eight
   * letters there is not even "is". Other languages need nine to thirteen
   * letters, a few with a large alphabet need more.
   */
  static readonly minWords = 400;

  readonly #stories: Stories;
  readonly #words: WordList;
  #text: StyledText = "...";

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
   * How many letters can be used, the extra ones included,
   * and how many are needed for a story.
   */
  countLetters(lessonKeys: LessonKeys): {
    readonly available: number;
    readonly needed: number;
  } {
    let letters = this.#allowedLetters(lessonKeys);
    const available = [...letters].length;
    let needed = available;
    for (const key of lessonKeys.findExcludedKeys()) {
      const letter = toLetters([key]);
      if (letters.includes(letter)) {
        continue;
      }
      if (this.#findWords(letters).length >= AiLesson.minWords) {
        break;
      }
      letters += letter;
      needed += 1;
    }
    return { available, needed };
  }

  makeRequest(lessonKeys: LessonKeys, rng: RNGStream): StoryRequest {
    const { settings } = this;
    const letters = this.#allowedLetters(lessonKeys);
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
      focus: focused != null ? toLetters([focused]) : null,
      punctuation: !settings.get(lessonProps.ai.lettersOnly),
      plainAccents: this.#plainAccents,
      review: settings.get(lessonProps.ai.review),
      words: [...new Set(words)],
      previous: [],
    };
  }

  /** The unlocked letters, and the next ones to be unlocked. */
  #allowedLetters(lessonKeys: LessonKeys): string {
    return toLetters([
      ...lessonKeys.findIncludedKeys(),
      ...lessonKeys
        .findExcludedKeys()
        .slice(0, this.settings.get(lessonProps.ai.extraLetters)),
    ]);
  }

  /**
   * Makes a lesson text from a story.
   * The letters that are still locked have their own style.
   */
  toLessonText(story: string, lessonKeys: LessonKeys): StyledText {
    const { language } = this.model;
    const codePoints = new Set(this.codePoints);
    if (this.settings.get(lessonProps.ai.lettersOnly)) {
      for (const codePoint of codePoints) {
        if (!language.includes(codePoint)) {
          codePoints.delete(codePoint);
        }
      }
    }
    let text = story.normalize();
    if (this.#plainAccents) {
      const allowed = new Set(this.#allowedLetters(lessonKeys));
      text = [...text]
        .map((c) => (allowed.has(language.lowerCase(c)) ? c : plainLetters(c)))
        .join("");
    }
    // Lowercase first, a keyboard can have "é" but not "É".
    if (this.settings.get(lessonProps.ai.lowercase)) {
      text = language.lowerCase(text);
    }
    text = filterText(text, codePoints);
    text = text.split(/\s+/).join(" ") || "...";
    const locked = new Set(toLetters(lessonKeys.findExcludedKeys()));
    const spans: { text: string; locked: boolean }[] = [];
    for (const char of text) {
      const isLocked = locked.has(language.lowerCase(char));
      const last = spans.at(-1);
      if (last?.locked === isLocked) {
        last.text += char;
      } else {
        spans.push({ text: char, locked: isLocked });
      }
    }
    return spans.map(({ text, locked }) =>
      locked ? { text, cls: "locked" } : text,
    );
  }

  /**
   * Returns the next story. If it is not ready, then returns the current one,
   * see the state of the stories.
   */
  override generate(lessonKeys: LessonKeys, rng: RNGStream): StyledText {
    const story = this.#stories.take(this.makeRequest(lessonKeys, rng));
    if (story != null) {
      this.#text = this.toLessonText(story.text, lessonKeys);
    }
    return this.#text;
  }
}

function toLetters(keys: readonly LessonKey[]): string {
  return String.fromCodePoint(...keys.map(({ letter }) => letter.codePoint));
}
