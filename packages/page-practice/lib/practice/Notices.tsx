import { type AiLesson } from "@keybr/lesson";
import { Icon } from "@keybr/widget";
import { mdiFlask } from "@mdi/js";
import { clsx } from "clsx";
import { type ReactNode, useSyncExternalStore } from "react";
import { FormattedMessage } from "react-intl";
import * as styles from "./Notices.module.less";

/** What there is to know about the current lesson, above its text. */
export function Notices({
  freePractice,
  aiLesson,
}: {
  readonly freePractice: boolean;
  /** The lesson, if it has AI stories. */
  readonly aiLesson: AiLesson | null;
}): ReactNode {
  return (
    <div className={styles.root}>
      <div className={styles.text} role="status">
        {freePractice && (
          <span className={styles.freePractice}>
            <Icon shape={mdiFlask} />{" "}
            <FormattedMessage
              id="practice.freePractice.notice"
              defaultMessage="Free practice: your results are not saved."
            />
          </span>
        )}
        {aiLesson != null && <StoryNotice lesson={aiLesson} />}
      </div>
    </div>
  );
}

/**
 * Tells why the text is a guided lesson and not a story. A built-in story needs
 * no explanation, unless the next stories cannot be written.
 */
function StoryNotice({ lesson }: { readonly lesson: AiLesson }): ReactNode {
  const { stories } = lesson;
  const state = useSyncExternalStore(stories.subscribe, stories.getState);
  const story = useSyncExternalStore(stories.subscribe, stories.getCurrent);
  if (state.type === "error") {
    const { message } = state.error;
    return (
      <>
        <span className={clsx(styles.story, styles.error)} title={message}>
          {message}
        </span>
        <button
          type="button"
          className={styles.retry}
          onClick={() => {
            stories.retry();
          }}
        >
          <FormattedMessage id="t_Retry" defaultMessage="Retry" />
        </button>
      </>
    );
  }
  if (story != null) {
    return null;
  }
  return (
    <span className={styles.story}>
      {state.type === "writing" ? (
        <FormattedMessage
          id="practice.aiStory.guidedMeanwhile"
          defaultMessage="Your story is being written… Here is a guided lesson until it is ready."
        />
      ) : (
        <FormattedMessage
          id="practice.aiStory.ready"
          defaultMessage="Your story is ready, it comes after this lesson."
        />
      )}
    </span>
  );
}
