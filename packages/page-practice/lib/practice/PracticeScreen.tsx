import { KeyboardProvider } from "@keybr/keyboard";
import { AiLesson, type Lesson } from "@keybr/lesson";
import { LessonLoader } from "@keybr/lesson-loader";
import { LoadingProgress } from "@keybr/pages-shared";
import { useKeyResets, useResults } from "@keybr/result";
import { AiStoryGate } from "./AiStoryGate.tsx";
import { Controller } from "./Controller.tsx";
import { displayEvent } from "./state/index.ts";
import { useProgress } from "./useProgress.ts";

export function PracticeScreen() {
  return (
    <KeyboardProvider>
      <LessonLoader>
        {(lesson) => <ProgressUpdater lesson={lesson} />}
      </LessonLoader>
    </KeyboardProvider>
  );
}

function ProgressUpdater({ lesson }: { readonly lesson: Lesson }) {
  const { results, appendResults } = useResults();
  const { keyResets } = useKeyResets();
  const [progress, { total, current }] = useProgress(
    lesson,
    results,
    keyResets,
  );
  if (progress == null) {
    return <LoadingProgress total={total} current={current} />;
  } else {
    const controller = (
      <Controller
        progress={progress}
        onResult={(result) => {
          if (result.validate()) {
            progress.append(result, displayEvent);
            appendResults([result]);
          }
        }}
      />
    );
    return lesson instanceof AiLesson ? (
      <AiStoryGate lesson={lesson} keyStatsMap={progress.keyStatsMap}>
        {controller}
      </AiStoryGate>
    ) : (
      controller
    );
  }
}
