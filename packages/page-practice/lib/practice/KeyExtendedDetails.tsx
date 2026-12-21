import { KeyDetailsChart } from "@keybr/chart";
import { catchError } from "@keybr/debug";
import { keyboardProps } from "@keybr/keyboard";
import { LearningRate, type LessonKey, Target } from "@keybr/lesson";
import { Key, KeyDetails } from "@keybr/lesson-ui";
import { usePageData } from "@keybr/pages-shared";
import { request } from "@keybr/request";
import { applyKeyResets, type KeyStats, useResults } from "@keybr/result";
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
  remove = removeStatistics,
}: {
  readonly lessonKey: LessonKey;
  readonly keyStats: KeyStats;
  /** Removes the statistics of a letter; replaceable in tests. */
  readonly remove?: (family: string, codePoint: number) => Promise<void>;
}): ReactNode {
  const { settings } = useSettings();
  const { formatMessage } = useIntl();
  const { publicUser } = usePageData();
  const { results, replaceResults } = useResults();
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
      {publicUser.id != null && keyStats.samples.length > 0 && (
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
                "Removes the statistics of this letter from all your lessons. " +
                "It has to be learned again. keybr.com keeps the old " +
                "statistics until you clear them there and sync.",
            })}
            onClick={() => {
              const message = formatMessage({
                id: "keyDetails.resetStatistics.message",
                defaultMessage:
                  "Remove the statistics of this letter from all your lessons? " +
                  "It has to be learned again. This cannot be undone.",
              });
              if (window.confirm(message)) {
                const family = settings.get(keyboardProps.layout).family;
                const { codePoint } = lessonKey.letter;
                remove(family, codePoint)
                  .then(() => {
                    // The server removed the data of the letter from the
                    // lessons it has. The same change to those of this page,
                    // so that the next lesson is made without them.
                    replaceResults(
                      results.map((result) =>
                        applyKeyResets(result, {
                          [family]: { [codePoint]: Infinity },
                        }),
                      ),
                    );
                  })
                  .catch(catchError);
              }
            }}
          />
        </div>
      )}
    </div>
  );
}

/** Asks the server to remove the statistics of a letter from the lessons. */
async function removeStatistics(
  family: string,
  codePoint: number,
): Promise<void> {
  const response = await request
    .POST("/_/sync/key-resets")
    .send({ family, codePoint });
  await response.blob();
}
