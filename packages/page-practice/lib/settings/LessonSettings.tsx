import {
  type AiLesson,
  type BooksLesson,
  type CodeLesson,
  type CustomTextLesson,
  type GuidedLesson,
  type Lesson,
  lessonProps,
  LessonType,
  type NumbersLesson,
  type WordListLesson,
} from "@keybr/lesson";
import { LessonLoader } from "@keybr/lesson-loader";
import { type Settings, useSettings } from "@keybr/settings";
import { Tab, TabList } from "@keybr/widget";
import { type ReactNode } from "react";
import { useIntl } from "react-intl";
import { AiLessonSettings } from "./lesson/AiLessonSettings.tsx";
import { BooksLessonSettings } from "./lesson/BooksLessonSettings.tsx";
import { ChronometerSettings } from "./lesson/ChronometerSettings.tsx";
import { CodeLessonSettings } from "./lesson/CodeLessonSettings.tsx";
import { CustomTextLessonSettings } from "./lesson/CustomTextLessonSettings.tsx";
import { DailyGoalSettings } from "./lesson/DailyGoalSettings.tsx";
import { GuidedLessonSettings } from "./lesson/GuidedLessonSettings.tsx";
import { LessonPreview } from "./lesson/LessonPreview.tsx";
import { NumbersLessonSettings } from "./lesson/NumbersLessonSettings.tsx";
import { WordListLessonSettings } from "./lesson/WordListLessonSettings.tsx";

export function LessonSettings(): ReactNode {
  const { formatMessage } = useIntl();
  const { settings, updateSettings } = useSettings();
  return (
    <>
      <TabList
        selectedIndex={LessonType.ALL.indexOf(settings.get(lessonProps.type))}
        onSelect={(index) => {
          updateSettings(
            settings.set(lessonProps.type, LessonType.ALL.at(index)),
          );
        }}
      >
        <Tab
          label={formatMessage({
            id: "t_Guided_lessons",
            defaultMessage: "Guided lessons",
          })}
        />
        <Tab
          label={formatMessage({
            id: "t_Common_words",
            defaultMessage: "Common words",
          })}
        />
        <Tab
          label={formatMessage({
            id: "t_Books",
            defaultMessage: "Books",
          })}
        />
        <Tab
          label={formatMessage({
            id: "t_Custom_text",
            defaultMessage: "Custom text",
          })}
        />
        <Tab
          label={formatMessage({
            id: "t_Source_code",
            defaultMessage: "Source code",
          })}
        />
        <Tab
          label={formatMessage({
            id: "t_Numbers",
            defaultMessage: "Numbers",
          })}
        />
        <Tab
          label={formatMessage({
            id: "t_AI_stories",
            defaultMessage: "AI stories",
          })}
        />
      </TabList>
      <LessonLoader>
        {(lesson) => (
          <>
            {tabBody(settings, lesson)}
            {/* A story costs money, so it has its own preview on demand. */}
            {settings.get(lessonProps.type) !== LessonType.AI && (
              <LessonPreview lesson={lesson} />
            )}
            <DailyGoalSettings />
            <ChronometerSettings />
          </>
        )}
      </LessonLoader>
    </>
  );
}

function tabBody(settings: Settings, lesson: Lesson): ReactNode {
  switch (settings.get(lessonProps.type)) {
    case LessonType.GUIDED:
      return <GuidedLessonSettings lesson={lesson as GuidedLesson} />;
    case LessonType.WORDLIST:
      return <WordListLessonSettings lesson={lesson as WordListLesson} />;
    case LessonType.BOOKS:
      return <BooksLessonSettings lesson={lesson as BooksLesson} />;
    case LessonType.CUSTOM:
      return <CustomTextLessonSettings lesson={lesson as CustomTextLesson} />;
    case LessonType.CODE:
      return <CodeLessonSettings lesson={lesson as CodeLesson} />;
    case LessonType.NUMBERS:
      return <NumbersLessonSettings lesson={lesson as NumbersLesson} />;
    case LessonType.AI:
      return <AiLessonSettings lesson={lesson as AiLesson} />;
    default:
      throw new Error();
  }
}
