import { randomInt } from "node:crypto";
import { ApplicationError } from "@fastr/errors";
import { Language } from "@keybr/keyboard";
import {
  LetterSet,
  plainLetters,
  splitSentences,
  type StoryRequest,
} from "@keybr/lesson";
import { Logger } from "@keybr/logger";
import { type Chat, type Message } from "./client.ts";

const maxRewrites = 2;

/** Writes a story with only the given letters, that makes sense. */
export async function writeStory(
  request: StoryRequest,
  chat: Chat,
  wordList: readonly string[] = [],
): Promise<string> {
  const checker = new WordChecker(request, wordList);
  const messages: Message[] = [
    { role: "system", content: systemPrompt },
    { role: "user", content: makePrompt(request) },
  ];
  let text = await writeDraft(request, chat, checker, messages, 3);
  if (!request.review) {
    return text;
  }
  let best = { text, count: Infinity };
  try {
    for (let rewrites = 0; ; rewrites++) {
      const problems = await reviewStory(request, chat, text);
      if (problems.length === 0) {
        return text;
      }
      if (problems.length < best.count) {
        best = { text, count: problems.length };
      }
      if (rewrites === maxRewrites) {
        break;
      }
      messages.push({ role: "user", content: makeRemarks(problems, request) });
      text = await writeDraft(request, chat, checker, messages, 2);
    }
  } catch (err: any) {
    // There is a story already, which is better than an error.
    Logger.warn("Cannot improve the story: %s", err.message);
  }
  return best.text;
}

/**
 * Asks for a story, and checks the words, because the models make mistakes
 * with the letters. Asks for corrections if needed. The sentences which are
 * still wrong after that are left out. Continues the given conversation.
 */
async function writeDraft(
  request: StoryRequest,
  chat: Chat,
  checker: WordChecker,
  messages: Message[],
  maxAttempts: number,
): Promise<string> {
  const longEnough = (text: string) => countWords(text) >= request.size * 0.5;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const answer = await chat(messages);
    const text = cleanStory(answer);
    const mistakes = checker.check(text);
    const share = checker.lockedShare(text);
    if (mistakes.length === 0 && longEnough(text)) {
      messages.push({ role: "assistant", content: text });
      return text;
    }
    if (attempt > 1) {
      const rest = checker.leaveOut(text);
      if (longEnough(rest)) {
        messages.push({ role: "assistant", content: rest });
        return rest;
      }
    }
    messages.push(
      { role: "assistant", content: answer },
      { role: "user", content: makeCorrection(mistakes, share, request) },
    );
  }
  throw new ApplicationError(
    "The model did not manage to write a story with only your letters. " +
      "Try again, or choose another model, more effort or more locked letters.",
  );
}

/**
 * Asks for the problems of a story, in a new conversation, so that the model
 * does not defend its own work. Returns an empty list if the story is good.
 */
async function reviewStory(
  { language, age }: StoryRequest,
  chat: Chat,
  text: string,
): Promise<string[]> {
  const name = languageName(language);
  const answer = await chat([
    {
      role: "system",
      content:
        `You are a strict editor and a native speaker of ${name}. ` +
        "You review tiny stories for people who learn to type.",
    },
    {
      role: "user",
      content: [
        `Review this story in ${name}:`,
        text,
        "Report only real problems: grammar or spelling mistakes, words that " +
          "do not exist or are used wrongly, sentences that mean nothing, " +
          "sentences that have nothing to do with the rest, and missing " +
          "steps that make the story impossible to follow. " +
          `Report also what is not suitable for a reader of ${age} years old.`,
        "The writer could use only a few letters of the alphabet. So simple " +
          "words, short sentences, repetition, an unusual plot or a dull " +
          "style are not problems.",
        'Answer with JSON only: {"problems": []} if a reader understands ' +
          "the story and the language is correct, otherwise " +
          '{"problems": ["what is wrong, with the words from the story"]}',
      ].join("\n\n"),
    },
  ]);
  return parseProblems(answer);
}

function parseProblems(answer: string): string[] {
  let problems;
  try {
    ({ problems } = JSON.parse(/\{.*\}/s.exec(answer)?.[0] ?? ""));
  } catch {
    // Handled below.
  }
  if (!Array.isArray(problems)) {
    throw new Error("The review has an unknown format");
  }
  return problems.slice(0, 8).map((item) => String(item).substring(0, 300));
}

function makeRemarks(
  problems: readonly string[],
  { letters, maxLocked }: StoryRequest,
): string {
  return [
    "An editor found these problems in the story:",
    ...problems.map((item) => `- ${item}`),
    "Rewrite the story to solve them, change the plot if needed. " +
      "All the previous rules still apply, with " +
      (maxLocked > 0
        ? `at most ${percents(maxLocked)} other letters than these: `
        : "only these letters: ") +
      [...letters].join(" "),
    "Answer with the text of the story only.",
  ].join("\n");
}

function languageName(language: string): string {
  return (
    new Intl.DisplayNames("en", { type: "language" }).of(language) ?? language
  );
}

const systemPrompt =
  "You write tiny stories for people who learn to type. They have learned " +
  "only some letters of the alphabet, the other letters are locked. " +
  "The stories are simple, but they make sense: somebody wants something, " +
  "something happens, and it ends. They fit the age of the reader. You check each word letter by letter " +
  "before you use it.";

function makePrompt(request: StoryRequest): string {
  const {
    language,
    size,
    letters,
    locked,
    maxLocked,
    age,
    themes,
    focus,
    punctuation,
    plainAccents,
    words,
    previous,
  } = request;
  const name = languageName(language);
  // A different one for each story.
  const theme = themes.length > 0 ? themes[randomInt(themes.length)] : null;
  return [
    `Write a story in ${name} of about ${size} words.`,
    `The reader is ${age} years old. Choose a subject, a tone and words that ` +
      "a reader of this age enjoys.",
    theme != null
      ? `The theme is: ${theme.replace("-", " ")}. If the usual words of this ` +
        "theme are not possible, then evoke it with other words."
      : "",
    ...(maxLocked > 0
      ? [
          `These letters are unlocked: ${[...letters].join(" ")}`,
          "All other letters are locked. At most " +
            `${percents(maxLocked)} of all the letters in the story can be ` +
            `locked ones, that is about ${Math.round(size * 4.5 * maxLocked)} ` +
            "letters in total. Count them. Use them for the words that make " +
            "the story clear and natural" +
            (locked !== ""
              ? `, preferably these: ${[...locked].slice(0, 5).join(" ")}.`
              : "."),
        ]
      : [
          `Use only these letters: ${[...letters].join(" ")}`,
          `These letters are forbidden: ${forbiddenLetters(request).join(" ")}`,
          "Every word that has a forbidden letter is forbidden, names and " +
            "endings of words included.",
        ]),
    "The spelling must be correct. " +
      (plainAccents
        ? "A letter with an accent is unlocked if the same letter without it " +
          "is unlocked, so write all accents as usual."
        : "A letter with an accent is a different letter than the same one " +
          "without it. Never leave out an accent to make a word possible, " +
          "use another word instead."),
    punctuation
      ? ""
      : "Do not use any word with an apostrophe or a hyphen." +
        (language === "fr"
          ? " So no elision at all (l', d', n', s', c', j', qu'): choose " +
            'words that begin with a consonant after "le", "la", "ne" and ' +
            '"se", or use "un", "une", "les", "des", "sa" or "son" if they ' +
            "are possible."
          : ""),
    focus != null
      ? `Prefer words with the letter "${focus}", if the story stays natural.`
      : "",
    "Write correct sentences, each with a verb, that tell one coherent story. " +
      "Do not write a list of words, and do not force rhymes. " +
      "If a word is not possible, then say it in a different way.",
    "Do not use digits, abbreviations, titles, headings, lists or emoji.",
    words.length > 0
      ? "Some of the possible words, other words are fine too: " +
        words.join(", ")
      : "",
    previous.length > 0
      ? "Write about something else than in these previous stories:\n" +
        previous.map((item) => `- ${item}`).join("\n")
      : "",
    "Answer with the text of the story only.",
  ]
    .filter((item) => item !== "")
    .join("\n\n");
}

/** The rest of the alphabet. */
function forbiddenLetters(request: StoryRequest): string[] {
  const { language } = request;
  const allowed = new LetterSet(request);
  let alphabet = String.fromCodePoint(...Language.ALL.get(language).alphabet);
  if (language === "fr") {
    alphabet += "kwàâêëîïôùûüœæ"; // Never taught in the lessons.
  }
  return [...new Set(alphabet)].filter((c) => !allowed.has(c));
}

function makeCorrection(
  mistakes: readonly Mistake[],
  share: number,
  { size, letters, maxLocked }: StoryRequest,
): string {
  if (mistakes.length === 0) {
    return `This is too short. Write about ${size} words, with the same rules.`;
  }
  return [
    ...(maxLocked > 0 && share > maxLocked
      ? [
          `The story has ${percents(share)} locked letters, at most ` +
            `${percents(maxLocked)} is possible.`,
          "Replace enough of these words:",
        ]
      : ["These words are wrong:"]),
    ...mistakes.map(({ word, reason }) => `- ${word}: ${reason}`),
    maxLocked > 0
      ? `The unlocked letters are: ${[...letters].join(" ")}`
      : `Only these letters are possible: ${[...letters].join(" ")}`,
    (maxLocked > 0
      ? "Rewrite the story with fewer locked letters. "
      : "Rewrite the story without these words. ") +
      "Change the sentences or the plot " +
      "if needed, the story must make sense. " +
      "Answer with the text of the story only.",
  ].join("\n");
}

function percents(value: number): string {
  return `${Math.round(value * 100)}%`;
}

export function cleanStory(text: string): string {
  return text
    .normalize()
    .replace(/[*_#`]/g, "")
    .replace(/[‘’]/g, "'")
    .replace(/«\s*|\s*»|[“”„]/g, '"')
    .replace(/\s*[–—]\s*/g, ", ")
    .replace(/…/g, "...")
    .replace(/\s+/g, " ")
    .trim();
}

export type Mistake = {
  readonly word: string;
  readonly reason: string;
  /** Whether the word cannot be in a lesson. */
  readonly fatal: boolean;
};

export class WordChecker {
  readonly #request: Pick<
    StoryRequest,
    "language" | "letters" | "maxLocked" | "punctuation" | "plainAccents"
  >;
  readonly #letters: LetterSet;
  readonly #accented = new Map<string, string>();

  constructor(
    request: Pick<
      StoryRequest,
      "language" | "letters" | "maxLocked" | "punctuation" | "plainAccents"
    >,
    wordList: readonly string[] = [],
  ) {
    this.#request = request;
    this.#letters = new LetterSet(request);
    if (request.language === "fr" && !request.plainAccents) {
      const known = new Set(wordList);
      for (const word of [...frenchWords, ...wordList]) {
        const plain = withoutAccents(word);
        const stem = word.replace(/és?$/, "");
        // Not if only the ending differs, both "arrive" and "arrivé" exist.
        if (!known.has(plain) && withoutAccents(stem) !== stem) {
          this.#accented.set(plain, word);
        }
      }
    }
  }

  lockedShare(text: string): number {
    return this.#letters.lockedShare(
      text.toLocaleLowerCase(this.#request.language),
    );
  }

  /** Leaves out as few sentences as needed to have only possible words. */
  leaveOut(text: string): string {
    const { maxLocked } = this.#request;
    const sentences = splitSentences(text).filter(
      (item) => !/\p{N}/u.test(item),
    );
    while (this.lockedShare(sentences.join(" ")) > maxLocked) {
      const shares = sentences.map((item) => this.lockedShare(item));
      sentences.splice(shares.indexOf(Math.max(...shares)), 1);
    }
    return sentences.join(" ");
  }

  check(text: string): Mistake[] {
    const { language, maxLocked, punctuation } = this.#request;
    const tooManyLocked = this.lockedShare(text) > maxLocked;
    const mistakes = new Map<string, Mistake>();
    const add = (word: string, reason: string, fatal: boolean) => {
      if (!mistakes.get(word)?.fatal) {
        mistakes.set(word, { word, reason, fatal });
      }
    };
    for (const item of text.toLocaleLowerCase(language).split(/\s+/)) {
      const word = item.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, "");
      if (!punctuation && /\p{L}['-]\p{L}/u.test(word)) {
        add(word, "has an apostrophe or a hyphen", false);
      }
      for (const part of word.split(/['-]/)) {
        const accented = this.#accented.get(part);
        if (accented != null) {
          add(word, `misspelled, it is "${accented}"`, false);
        }
      }
      if (/\p{N}/u.test(word)) {
        add(word, "has digits", true);
      }
      const locked = new Set(
        [...word].filter((c) => this.#letters.isLocked(c)),
      );
      if (tooManyLocked && locked.size > 0) {
        add(word, `has the locked ${[...locked].join(", ")}`, true);
      }
    }
    return [...mistakes.values()];
  }
}

// Common words with the letters that are not in the word list.
const frenchWords = (
  "même tête être fête forêt fenêtre rêve bête arrêt arrête " +
  "âme âge château gâteau île maître connaître naître goût août hôtel " +
  "hôpital côté bientôt plutôt drôle contrôle âne"
).split(" ");

function withoutAccents(word: string): string {
  return [...word].map(plainLetters).join("");
}

function countWords(text: string): number {
  return text.split(/\s+/).filter((word) => /\p{L}/u.test(word)).length;
}
