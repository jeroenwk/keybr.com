import { Icon } from "@keybr/widget";
import { mdiFlask } from "@mdi/js";
import { type ReactNode } from "react";
import { FormattedMessage } from "react-intl";
import * as styles from "./FreePracticeNotice.module.less";

export function FreePracticeNotice(): ReactNode {
  return (
    <div className={styles.root}>
      <div className={styles.text} role="status">
        <Icon shape={mdiFlask} />{" "}
        <FormattedMessage
          id="practice.freePractice.notice"
          defaultMessage="Free practice: your results are not saved."
        />
      </div>
    </div>
  );
}
