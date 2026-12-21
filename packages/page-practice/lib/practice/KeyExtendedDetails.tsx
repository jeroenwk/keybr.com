import { KeyDetailsChart } from "@keybr/chart";
import { catchError } from "@keybr/debug";
import { keyboardProps } from "@keybr/keyboard";
import { LearningRate, type LessonKey, Target } from "@keybr/lesson";
import { Key, KeyDetails } from "@keybr/lesson-ui";
import { type KeyStats, useKeyResets } from "@keybr/result";
import { useSettings } from "@keybr/settings";
import { Box, Button, Icon } from "@keybr/widget";
import { mdiRestart } from "@mdi/js";
import { type ReactNode } from "react";
import { useIntl } from "react-intl";
import * as styles from "./KeyExtendedDetails.module.less";
import { LearningRateDescription } from "./LearningRateDescription.tsx";

export function KeyExtendedDetails({
  lessonKey,
  keyStats,
}: {
  readonly lessonKey: LessonKey;
  readonly keyStats: KeyStats;
}): ReactNode {
  const { settings } = useSettings();
  const { formatMessage } = useIntl();
  const { canResetKeyStats, resetKeyStats } = useKeyResets();
  const target = new Target(settings);
  const learningRate = LearningRate.from(keyStats.samples, target);
  return (
    <div className={styles.root}>
      <Box alignItems="center" justifyContent="center">
        <Key lessonKey={lessonKey} size="large" />
        <KeyDetails lessonKey={lessonKey} />
      </Box>
      <LearningRateDescription
        lessonKey={lessonKey}
        learningRate={learningRate}
      />
      <KeyDetailsChart
        lessonKey={lessonKey}
        learningRate={learningRate}
        width="50rem"
        height="15rem"
      />
      {canResetKeyStats && keyStats.samples.length > 0 && (
        // A click here must not take the focus away from the typing area.
        <div
          className={styles.reset}
          onMouseDown={(event) => {
            event.preventDefault();
          }}
        >
          <Button
            icon={<Icon shape={mdiRestart} />}
            label={formatMessage({
              id: "t_Reset_statistics",
              defaultMessage: "Reset statistics",
            })}
            title={formatMessage({
              id: "keyDetails.resetStatistics.description",
              defaultMessage:
                "Lessons typed before now will no longer count for this " +
                "letter. It has to be learned again.",
            })}
            onClick={() => {
              const message = formatMessage({
                id: "keyDetails.resetStatistics.message",
                defaultMessage:
                  "Reset the statistics of this letter? Lessons typed before " +
                  "now will no longer count for it, and it has to be learned " +
                  "again. This cannot be undone.",
              });
              if (window.confirm(message)) {
                resetKeyStats(
                  settings.get(keyboardProps.layout).family,
                  lessonKey.letter.codePoint,
                ).catch(catchError);
              }
            }}
          />
        </div>
      )}
    </div>
  );
}
