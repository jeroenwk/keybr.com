import { Dir } from "@keybr/intl";
import { type AiLesson } from "@keybr/lesson";
import { names } from "@keybr/lesson-ui";
import { useSettings } from "@keybr/settings";
import { Button, Icon, IconButton, useView } from "@keybr/widget";
import {
  mdiAspectRatio,
  mdiCog,
  mdiFlask,
  mdiFlaskOutline,
  mdiHelpCircleOutline,
  mdiRedo,
  mdiUndo,
} from "@mdi/js";
import { memo, type ReactNode } from "react";
import { useIntl } from "react-intl";
import { views } from "../views.tsx";
import * as styles from "./Controls.module.less";
import { LikeStoryButton } from "./LikeStoryButton.tsx";

export const Controls = memo(function Controls({
  aiLesson = null,
  freePractice,
  onChangeView,
  onResetLesson,
  onSkipLesson,
  onToggleFreePractice,
  onHelp,
}: {
  /** The lesson, if it has AI stories, which can be liked. */
  readonly aiLesson?: AiLesson | null;
  readonly freePractice: boolean;
  readonly onChangeView: () => void;
  readonly onResetLesson: () => void;
  readonly onSkipLesson: () => void;
  readonly onToggleFreePractice: () => void;
  readonly onHelp: () => void;
}): ReactNode {
  const { formatMessage } = useIntl();
  const { settings } = useSettings();
  const { setView } = useView(views);
  return (
    <div id={names.controls} className={styles.controls}>
      <IconButton
        icon={<Icon shape={mdiHelpCircleOutline} />}
        title={formatMessage({
          id: "practice.widget.showTour.description",
          defaultMessage: "Show a guided tour with help slides.",
        })}
        onClick={onHelp}
      />
      <Dir swap="icon">
        <IconButton
          icon={<Icon shape={mdiUndo} />}
          title={formatMessage({
            id: "practice.widget.resetLesson.description",
            defaultMessage: "Reset the current lesson (Ctrl + Left Arrow).",
          })}
          onClick={onResetLesson}
        />
        <IconButton
          icon={<Icon shape={mdiRedo} />}
          title={formatMessage({
            id: "practice.widget.skipLesson.description",
            defaultMessage: "Skip the current lesson (Ctrl + Right Arrow).",
          })}
          onClick={onSkipLesson}
        />
      </Dir>
      <IconButton
        icon={<Icon shape={freePractice ? mdiFlask : mdiFlaskOutline} />}
        title={
          freePractice
            ? formatMessage({
                id: "practice.widget.freePracticeOff.description",
                defaultMessage:
                  "Stop free practice. Your results are saved again.",
              })
            : formatMessage({
                id: "practice.widget.freePracticeOn.description",
                defaultMessage:
                  "Start free practice. Your results are not saved and do not change your progress.",
              })
        }
        onClick={onToggleFreePractice}
      />
      {aiLesson != null && <LikeStoryButton lesson={aiLesson} />}
      <IconButton
        icon={<Icon shape={mdiAspectRatio} />}
        title={formatMessage({
          id: "practice.widget.switchView.description",
          defaultMessage: "Switch the current interface layout.",
        })}
        onClick={onChangeView}
      />
      {settings.isNew ? (
        <Button
          icon={<Icon shape={mdiCog} />}
          label={formatMessage({
            id: "t_Settings",
            defaultMessage: "Settings",
          })}
          title={formatMessage({
            id: "practice.widget.settings.description",
            defaultMessage:
              "Change lesson settings, configure language, keyboard layout, etc.",
          })}
          onClick={() => {
            setView("settings");
          }}
        />
      ) : (
        <IconButton
          icon={<Icon shape={mdiCog} />}
          title={formatMessage({
            id: "practice.widget.settings.description",
            defaultMessage:
              "Change lesson settings, configure language, keyboard layout, etc.",
          })}
          onClick={() => {
            setView("settings");
          }}
        />
      )}
    </div>
  );
});
