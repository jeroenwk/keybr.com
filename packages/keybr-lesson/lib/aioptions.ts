import { Enum, type EnumItem } from "@keybr/lang";

/** Where to send the requests to. The address is known to our server only. */
export class AiServer implements EnumItem {
  static readonly ZAI_CODING = new AiServer(
    "zai-coding",
    "Z.AI GLM Coding Plan",
  );
  static readonly ZAI_API = new AiServer("zai-api", "Z.AI API (pay per use)");
  static readonly ALL = new Enum<AiServer>(
    AiServer.ZAI_CODING,
    AiServer.ZAI_API,
  );

  private constructor(
    readonly id: string,
    readonly name: string,
  ) {
    Object.freeze(this);
  }

  toString() {
    return this.name;
  }

  toJSON() {
    return this.id;
  }
}

export class AiModel implements EnumItem {
  static readonly GLM_5_4 = new AiModel("glm-5.4", "GLM-5.4");
  static readonly GLM_5_3 = new AiModel("glm-5.3", "GLM-5.3");
  static readonly GLM_5_3_FLASH = new AiModel("glm-5.3-flash", "GLM-5.3-Flash");
  static readonly ALL = new Enum<AiModel>(
    AiModel.GLM_5_4,
    AiModel.GLM_5_3,
    AiModel.GLM_5_3_FLASH,
  );

  private constructor(
    readonly id: string,
    readonly name: string,
  ) {
    Object.freeze(this);
  }

  toString() {
    return this.name;
  }

  toJSON() {
    return this.id;
  }
}

export class AiEffort implements EnumItem {
  static readonly LOW = new AiEffort("low");
  static readonly HIGH = new AiEffort("high");
  static readonly MAX = new AiEffort("max");
  static readonly ALL = new Enum<AiEffort>(
    AiEffort.LOW,
    AiEffort.HIGH,
    AiEffort.MAX,
  );

  private constructor(readonly id: string) {
    Object.freeze(this);
  }

  toString() {
    return this.id;
  }

  toJSON() {
    return this.id;
  }
}

/** What the stories are about. */
export const storyThemes = [
  "science",
  "biology",
  "nature",
  "history",
  "travel",
  "sports",
  "daily-life",
  "adventure",
  "fable",
  "fairy-tale",
  "fantasy",
  "science-fiction",
  "mystery",
  "thriller",
  "romance",
  "humor",
] as const;

export type StoryTheme = (typeof storyThemes)[number];
