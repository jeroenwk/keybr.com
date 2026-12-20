import { Name, Value } from "@keybr/widget";
import { memo, useEffect, useReducer } from "react";
import { useIntl } from "react-intl";
import { type Chronometer, formatChronometer } from "./chronometer.ts";
import * as styles from "./indicators.module.less";

export const ChronometerRow = memo(function ChronometerRow({
  chronometer,
}: {
  chronometer: Chronometer;
}) {
  const { formatMessage } = useIntl();
  return (
    <div className={styles.row}>
      <Name
        className={styles.name}
        name={formatMessage({
          id: "t_Chronometer",
          defaultMessage: "Chronometer",
        })}
      />
      <span className={styles.value}>
        <ChronometerValue chronometer={chronometer} />
      </span>
    </div>
  );
});

// Separate, so that only the digits are updated while typing.
function ChronometerValue({ chronometer }: { chronometer: Chronometer }) {
  const [, update] = useReducer((count: number) => count + 1, 0);
  useEffect(() => chronometer.subscribe(update), [chronometer]);
  const { running } = chronometer;
  useEffect(() => {
    if (running) {
      const id = setInterval(update, 100);
      return () => {
        clearInterval(id);
      };
    }
    return undefined;
  }, [running]);
  return <Value value={formatChronometer(chronometer.time)} />;
}
