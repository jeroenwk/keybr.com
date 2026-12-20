import { test } from "node:test";
import { loadWordList } from "@keybr/content-words";
import { Language } from "@keybr/keyboard";
import { type StoryRequest } from "@keybr/lesson";
import { deepEqual, equal, includes, rejects } from "rich-assert";
import { type Message } from "./client.ts";
import { cleanStory, WordChecker, writeStory } from "./story.ts";

const words = await loadWordList(Language.FR);

const request: StoryRequest = {
  server: "zai-coding",
  model: "glm-5.4",
  effort: "low",
  language: "fr",
  size: 20,
  letters: "eirnutsalo",
  focus: "o",
  punctuation: false,
  plainAccents: false,
  review: false,
  locked: "émcd",
  maxLocked: 0,
  age: 30,
  themes: [],
  words: ["tout", "sont"],
  previous: [],
};

const good =
  "La nuit est lente. Un rat seul erre sur la terre. Il sent une tarte et " +
  "la tire. Une tante rentre et insulte le rat.";

function fakeChat(...answers: string[]) {
  const calls: Message[][] = [];
  return {
    calls,
    chat: async (messages: readonly Message[]) => {
      calls.push([...messages]);
      return answers[calls.length - 1];
    },
  };
}

test("accept a good story", async () => {
  const { calls, chat } = fakeChat(`**${good}**\n`);
  equal(await writeStory(request, chat, words), good);
  equal(calls.length, 1);
  const prompt = calls[0][1].content;
  includes(prompt, "in French of about 20 words");
  includes(prompt, "only these letters: e i r n u t s a l o\n");
  includes(prompt, "forbidden: b c ç d é è f");
  includes(prompt, " à ");
  includes(prompt, "no elision");
});

test("ask to correct the wrong words", async () => {
  const { calls, chat } = fakeChat(`${good} Le chat dort.`, good);
  equal(await writeStory(request, chat, words), good);
  equal(calls.length, 2);
  includes(calls[1][3].content, "- chat: has the locked c, h\n");
  includes(calls[1][3].content, "- dort: has the locked d\n");
});

test("leave out the sentences that stay wrong", async () => {
  const bad = `${good} Le chat dort.`;
  const { calls, chat } = fakeChat(bad, bad);
  equal(await writeStory(request, chat, words), good);
  equal(calls.length, 2);
});

test("give up if there is no story", async () => {
  const { calls, chat } = fakeChat("Bof.", "Bof.", "Bof.");
  await rejects(writeStory(request, chat, words), /did not manage/);
  equal(calls.length, 3);
});

test("check French words", () => {
  const checker = new WordChecker(
    { ...request, letters: "eirnutsaloémcdvp" },
    words,
  );
  const check = (text: string) =>
    checker.check(text).map(({ word, fatal }) => [word, fatal]);
  deepEqual(check("Il arrive, et elle compte. Tu es arrivé ici."), []);
  deepEqual(check("Il etait tres seul, meme ici."), [
    ["etait", false],
    ["tres", false],
    ["meme", false],
  ]);
  deepEqual(check("Il va à la rue."), [["à", true]]);
  deepEqual(check("Elle aime l’air.".replace("’", "'")), [["l'air", false]]);
  deepEqual(check("2 rues"), [["2", true]]);
  deepEqual(
    new WordChecker({ ...request, punctuation: true }, words).check("l'air"),
    [],
  );
});

test("replace accented letters", () => {
  const plain = { ...request, plainAccents: true, letters: "eirnutsalomc" };
  const checker = new WordChecker(plain, words);
  deepEqual(
    checker.check("Il était là, à côté, en été. Ma sœur etait là."),
    [],
  );
  deepEqual(
    checker.check("Où dort-elle").map(({ word }) => word),
    ["dort-elle"],
  );
});

test("clean a story", () => {
  equal(
    cleanStory("# « Oui »,  dit-il…\nL’eau – froide."),
    '"Oui", dit-il... L\'eau, froide.',
  );
});

const reviewed = { ...request, review: true };
const better = good.replace("rentre", "sort");
const noProblems = '```json\n{"problems": []}\n```';
const problems = (...list: string[]) => JSON.stringify({ problems: list });

test("review a good story", async () => {
  const { calls, chat } = fakeChat(good, noProblems);
  equal(await writeStory(reviewed, chat, words), good);
  equal(calls.length, 2);
  equal(calls[1].length, 2); // A new conversation.
  includes(calls[1][1].content, good);
});

test("rewrite a story that makes no sense", async () => {
  const { calls, chat } = fakeChat(
    good,
    problems("why does she enter?"),
    `${better} Le chat dort.`, // The letters are checked again.
    better,
    noProblems,
  );
  equal(await writeStory(reviewed, chat, words), better);
  equal(calls.length, 5);
  equal(calls[2].at(-2)!.content, good);
  includes(calls[2].at(-1)!.content, "- why does she enter?\n");
});

test("review a story with sentences left out", async () => {
  const bad = `${good} Le chat dort.`;
  const { calls, chat } = fakeChat(bad, bad, noProblems);
  equal(await writeStory(reviewed, chat, words), good);
  equal(calls.length, 3);
  equal(calls[2][1].content.includes("chat"), false);
});

test("return the best story if the problems remain", async () => {
  const { calls, chat } = fakeChat(
    good,
    problems("1", "2"),
    better,
    problems("1"),
    good,
    problems("1", "2", "3"),
  );
  equal(await writeStory(reviewed, chat, words), better);
  equal(calls.length, 6);
});

test("return the story if the review or the rewrite fails", async () => {
  equal(await writeStory(reviewed, fakeChat(good, "Nice!").chat, words), good);
  equal(
    await writeStory(
      reviewed,
      fakeChat(good, problems("1"), "Bof.", "Bof.").chat,
      words,
    ),
    good,
  );
});

test("allow some locked letters", async () => {
  const some = { ...request, maxLocked: 0.1 };
  const bad = `${good} Bob fume chez Zoé, bof.`;
  const { calls, chat } = fakeChat(bad, `${good} Le chat est ici.`);
  equal(await writeStory(some, chat, words), `${good} Le chat est ici.`);
  includes(calls[0][1].content, "At most 10% of all the letters");
  includes(calls[0][1].content, "about 9 letters");
  includes(calls[0][1].content, "preferably these: é m c d.");
  includes(
    calls[1][3].content,
    "The story has 11% locked letters, at most 10%",
  );
  // Only as many sentences are left out as needed.
  equal(
    await writeStory(
      some,
      fakeChat(
        `${good} Le chat est ici. Bob fume chez Zoé, bof.`,
        `${good} Le chat est ici. Bob fume chez Zoé, bof.`,
      ).chat,
      words,
    ),
    `${good} Le chat est ici.`,
  );
});

test("age and theme", async () => {
  const { calls, chat } = fakeChat(good);
  await writeStory(
    { ...request, age: 8, themes: ["science-fiction"] },
    chat,
    words,
  );
  includes(calls[0][1].content, "The reader is 8 years old");
  includes(calls[0][1].content, "The theme is: science fiction.");
});
