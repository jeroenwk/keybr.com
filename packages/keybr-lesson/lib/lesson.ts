import {
  type Keyboard,
  KeyboardOptions,
  type WeightedCodePointSet,
} from "@keybr/keyboard";
import { type Letter, PhoneticModel } from "@keybr/phonetic-model";
import { LCG, type RNGStream } from "@keybr/rand";
import { type KeyStatsMap, type Result, ResultGroups } from "@keybr/result";
import { type Settings } from "@keybr/settings";
import { type StyledText } from "@keybr/textinput";
import { type LessonKeys } from "./key.ts";

export abstract class Lesson {
  static rng: RNGStream = LCG(Date.now());

  readonly settings: Settings;
  readonly keyboard: Keyboard;
  readonly codePoints: WeightedCodePointSet;
  readonly model: PhoneticModel;

  protected constructor(
    settings: Settings,
    keyboard: Keyboard,
    model: PhoneticModel,
  ) {
    this.settings = settings;
    this.keyboard = keyboard;
    this.codePoints = keyboard.getCodePoints();
    this.model = PhoneticModel.restrict(model, this.codePoints);
  }

  filter(results: readonly Result[]): readonly Result[] {
    return ResultGroups.byLayoutFamily(results).get(
      KeyboardOptions.from(this.settings).layout.family,
    );
  }

  abstract get letters(): readonly Letter[];

  abstract update(keyStatsMap: KeyStatsMap): LessonKeys;

  /**
   * The end positions of the sentences in the last generated text, to highlight
   * the current one, or an empty list if the sentences are not highlighted.
   */
  get sentenceEnds(): readonly number[] {
    return [];
  }

  /**
   * The end positions of the parts of the sentences between the commas, in the
   * last generated text, or an empty list if these are not highlighted.
   * The sentence ends are clause ends as well.
   */
  get clauseEnds(): readonly number[] {
    return [];
  }

  /**
   * The last generated text was typed or skipped. A lesson that continues a
   * longer text, such as a story, then continues after it.
   */
  advance(): void {}

  abstract generate(lessonKeys: LessonKeys, rng: RNGStream): StyledText;
}
