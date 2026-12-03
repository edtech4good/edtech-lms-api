import { Op } from "sequelize";
import { OrgContext } from "src/decorators/org.decorator";
import { baselinequestion } from "src/models/data-models/baselinequestion";
import { curriculumbaseline } from "src/models/data-models/curriculumbaseline";
import { curriculums } from "src/models/data-models/curriculums";
import { grades } from "src/models/data-models/grades";
import { lessonpracticequestions } from "src/models/data-models/lessonpracticequestions";
import { lessonpractices } from "src/models/data-models/lessonpractices";
import { lessonquizquestions } from "src/models/data-models/lessonquizquestions";
import { lessonquizzes } from "src/models/data-models/lessonquizzes";
import { lessons } from "src/models/data-models/lessons";
import { levelquizquestions } from "src/models/data-models/levelquizquestions";
import { levels } from "src/models/data-models/levels";
import { ValidationException } from "src/models/ValidationException";
import { ownedIds } from "./content-scope";

/**
 * A question in the library that is still used must not be deleted or switched off there. Doing so only sets a flag on the
 * library question: the practices, quizzes and baselines that use it keep it, learners are still served and graded on it, and
 * the author believes it is gone. So both writes are refused (400, on `questionid`) until the author has removed the question
 * from the places that use it.
 *
 * A question is IN USE when it has an active link (the link's status is on, and for a baseline link it is not deleted) in a
 * practice, a lesson quiz, a module (level) quiz or a baseline, and that link's container and every ancestor up to the
 * curriculum still exist and are not deleted. A container or ancestor that is only switched OFF still counts: switching it back
 * on would show the question again. A link that is switched off, or one under a deleted lesson, module, grade or curriculum,
 * does not count: nothing can reach the question through it.
 *
 * Every place that uses it counts, but a place outside the caller's organisation is never named (it would reveal another
 * organisation's content); it is folded into the count, or reported as "content of another organisation" when it is the only one.
 * Call it BEFORE anything is written.
 */

type Place = { label: string; curriculumid: string; kind: number; key: string };

/** The name an author gave a practice, quiz or baseline (required, 3 to 100 characters, no default text); blank only on old rows. */
const named = (kind: string, name: string | null | undefined, of: string): string => {
  const trimmed = (name ?? "").trim();
  return trimmed ? `the ${kind} ${trimmed} of ${of}` : `the ${kind} of ${of}`;
};

const MAX_NAMED = 3;
const ids = (rows: Array<Record<string, unknown>>, column: string): string[] => [...new Set(rows.map((r) => r[column] as string).filter(Boolean))];

/** The curriculums (by id, with their name) that exist and are not deleted. */
const liveCurriculums = async (curriculumids: string[]): Promise<Map<string, string>> => {
  if (curriculumids.length === 0) return new Map();
  const rows = await curriculums.findAll({ where: { curriculumid: { [Op.in]: curriculumids }, isdeleted: false }, attributes: ["curriculumid", "curriculumname"] });
  return new Map(rows.map((r) => [r.curriculumid, r.curriculumname]));
};

/** The levels that exist, are not deleted and sit under a grade and a curriculum that are not deleted: level id to its name and curriculum. */
const liveLevels = async (levelids: string[]): Promise<Map<string, { name: string; curriculumid: string }>> => {
  const out = new Map<string, { name: string; curriculumid: string }>();
  if (levelids.length === 0) return out;
  const levelRows = await levels.findAll({ where: { levelid: { [Op.in]: levelids }, isdeleted: false }, attributes: ["levelid", "levelname", "gradeid"] });
  const gradeRows = levelRows.length === 0 ? [] : await grades.findAll({ where: { gradeid: { [Op.in]: ids(levelRows as never, "gradeid") }, isdeleted: false }, attributes: ["gradeid", "curriculumid"] });
  const gradeCurriculum = new Map(gradeRows.map((g) => [g.gradeid, g.curriculumid]));
  const live = await liveCurriculums([...new Set(gradeRows.map((g) => g.curriculumid))]);
  for (const level of levelRows) {
    const curriculumid = gradeCurriculum.get(level.gradeid);
    if (curriculumid && live.has(curriculumid)) out.set(level.levelid, { name: level.levelname, curriculumid });
  }
  return out;
};

/** The lessons that exist, are not deleted and sit under a live level, grade and curriculum: lesson id to its name and curriculum. */
const liveLessons = async (lessonids: string[]): Promise<Map<string, { name: string; curriculumid: string }>> => {
  const out = new Map<string, { name: string; curriculumid: string }>();
  if (lessonids.length === 0) return out;
  const lessonRows = await lessons.findAll({ where: { lessonid: { [Op.in]: lessonids }, isdeleted: false }, attributes: ["lessonid", "lessonname", "levelid"] });
  const live = await liveLevels(ids(lessonRows as never, "levelid"));
  for (const lesson of lessonRows) {
    const level = live.get(lesson.levelid);
    if (level) out.set(lesson.lessonid, { name: lesson.lessonname, curriculumid: level.curriculumid });
  }
  return out;
};

/** Every place that uses the question, once per container: the ids are de-duplicated before each container is read, so the same question twice in one quiz is one place. */
export const placesUsingQuestion = async (questionid: string): Promise<Place[]> => {
  const places: Place[] = [];
  const add = (place: Place) => places.push(place);

  const practiceLinks = await lessonpracticequestions.findAll({ where: { questionid, lessonpracticequestionstatus: true }, attributes: ["lessonpracticeid"] });
  if (practiceLinks.length > 0) {
    const practices = await lessonpractices.findAll({ where: { lessonpracticeid: { [Op.in]: ids(practiceLinks as never, "lessonpracticeid") } }, attributes: ["lessonpracticeid", "lessonid", "lessonpracticename"] });
    const live = await liveLessons(ids(practices as never, "lessonid"));
    for (const practice of practices) {
      const lesson = live.get(practice.lessonid);
      if (lesson) add({ label: named("practice", practice.lessonpracticename, lesson.name), curriculumid: lesson.curriculumid, kind: 0, key: practice.lessonpracticeid });
    }
  }

  const quizLinks = await lessonquizquestions.findAll({ where: { questionid, lessonquizquestionstatus: true }, attributes: ["lessonquizid"] });
  if (quizLinks.length > 0) {
    const quizzes = await lessonquizzes.findAll({ where: { lessonquizid: { [Op.in]: ids(quizLinks as never, "lessonquizid") } }, attributes: ["lessonquizid", "lessonid", "lessonquizname"] });
    const live = await liveLessons(ids(quizzes as never, "lessonid"));
    for (const quiz of quizzes) {
      const lesson = live.get(quiz.lessonid);
      if (lesson) add({ label: named("quiz", quiz.lessonquizname, lesson.name), curriculumid: lesson.curriculumid, kind: 1, key: quiz.lessonquizid });
    }
  }

  const levelLinks = await levelquizquestions.findAll({ where: { questionid, levelquizquestionstatus: true }, attributes: ["levelid"] });
  if (levelLinks.length > 0) {
    const live = await liveLevels(ids(levelLinks as never, "levelid"));
    for (const levelid of ids(levelLinks as never, "levelid")) {
      const level = live.get(levelid);
      if (level) add({ label: `the quiz of ${level.name}`, curriculumid: level.curriculumid, kind: 2, key: levelid });
    }
  }

  const baselineLinks = await baselinequestion.findAll({ where: { questionid, baselinequestionstatus: true, isdeleted: false }, attributes: ["curriculumbaselineid"] });
  if (baselineLinks.length > 0) {
    const baselines = await curriculumbaseline.findAll({ where: { curriculumbaselineid: { [Op.in]: ids(baselineLinks as never, "curriculumbaselineid") }, isdeleted: false }, attributes: ["curriculumbaselineid", "curriculumid", "baselinename"] });
    const live = await liveCurriculums(ids(baselines as never, "curriculumid"));
    for (const baseline of baselines) {
      const name = live.get(baseline.curriculumid);
      if (name !== undefined) add({ label: named("baseline", baseline.baselinename, name), curriculumid: baseline.curriculumid, kind: 3, key: baseline.curriculumbaselineid });
    }
  }
  // a stable order (kind, then text, then id), so the same places are named each time whatever order the database returns them in
  return places.sort((a, b) => a.kind - b.kind || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
};

const joinPlaces = (items: string[]): string => (items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

/**
 * Refuses (a ValidationException: 400, on `questionid`) when the question is in use, naming up to three places (then "and <n> more").
 * `org` is the caller's context, as the routes pass it: the places outside its organisation are counted but not named. With no
 * context at all, every place is named.
 */
export const assertQuestionNotInUse = async (org: OrgContext | undefined, questionid: string): Promise<void> => {
  const places = await placesUsingQuestion(questionid);
  if (places.length === 0) return;
  const inScope = org === undefined ? undefined : await ownedIds(org, "curriculum"); // undefined: everything is in scope
  const visible = inScope === undefined ? places : places.filter((p) => inScope.includes(p.curriculumid));
  const hidden = places.length - visible.length;
  // Places that read the same (two lessons of one name in two modules) are named once. "<n> more" counts the DIFFERENT
  // texts not named (after that folding) plus every place in another organisation (one each: it has no text to fold on).
  const labels = [...new Set(visible.map((p) => p.label))];
  const shown = labels.slice(0, MAX_NAMED);
  const more = labels.length - shown.length + hidden;
  const items = shown.length === 0 ? ["content of another organisation"] : more > 0 ? [...shown, `${more} more`] : shown;
  throw new ValidationException([{ field: "questionid", message: `This question is used in ${joinPlaces(items)}. Remove it there first.` }]);
};
