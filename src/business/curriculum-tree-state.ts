/**
 * Per-node state for the curriculum tree: `published`, `changed` or `never`, from edit times against the time of the
 * curriculum's current publication, rolled up to the ancestors. Pure: it reads rows it is handed and reads no table.
 *
 * The rule (an estimate, cheap to compute and deliberately over-reporting; the publish drawer is the exact diff):
 *  - a curriculum with no current publication (never published, or retired): every node is `never`;
 *  - otherwise, with `p` the time of the current publication:
 *    - a node created at or after `p` is `never`;
 *    - a node is `changed` when its own row, or anything below it, was written at or after `p`. Below a node counts
 *      deleted and switched-off descendants (a curriculum's baselines and their questions too: they are in the publication), the learning items, plans, practices and quizzes of a lesson, the bank
 *      questions and documents its question links and items point at, and the translations of any of these;
 *    - otherwise it is `published`;
 *    - a child that is `never` or `changed` makes its parent `changed`.
 *
 * Times are compared in whole seconds: the audit columns are `TIMESTAMP` (no fractional seconds) while a publication's
 * time has milliseconds, so a write in the same second as a publish reads as `changed`, never as `published`.
 *
 * A row's time is the latest of its `created_at`, `updated_at`, `deleted_at` and `lastupdated`.
 */

export type NodeState = "published" | "changed" | "never";

/** A row as read: only the columns named here are used, and any of them may be absent (not selected, or null). */
export interface StampedRow {
  created_at?: unknown;
  updated_at?: unknown;
  deleted_at?: unknown;
  lastupdated?: unknown;
}

const msOf = (value: unknown): number => {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "string" || typeof value === "number") {
    const t = new Date(value).getTime();
    return Number.isNaN(t) ? 0 : t;
  }
  return 0;
};

const secondOf = (ms: number): number => Math.floor(ms / 1000);

/** The latest time any audit column of the row holds, in milliseconds (0 when it holds none). */
export const rowTime = (row: StampedRow): number => Math.max(msOf(row.created_at), msOf(row.updated_at), msOf(row.deleted_at), msOf(row.lastupdated));

/** Is `ms` (a time that holds something) in the same whole second as `since`, or later? */
const atOrAfter = (ms: number, since: number): boolean => ms > 0 && secondOf(ms) >= secondOf(since);

/** The earliest moment a row could have been written for a publication at `publishedat` to be older than it, as a date to query with. */
export const sinceFloor = (publishedat: Date): Date => new Date(secondOf(publishedat.getTime()) * 1000);

export interface TreeRows {
  curriculums: Array<StampedRow & { curriculumid: string }>;
  grades: Array<StampedRow & { gradeid: string; curriculumid: string }>;
  levels: Array<StampedRow & { levelid: string; gradeid: string }>;
  lessons: Array<StampedRow & { lessonid: string; levelid: string }>;
  learnings: Array<StampedRow & { lessonlearningid: string; lessonid: string; documentid?: string | null }>;
  plans: Array<StampedRow & { lessonplanid: string; lessonid: string; documentid?: string | null }>;
  practices: Array<StampedRow & { lessonpracticeid: string; lessonid: string }>;
  quizzes: Array<StampedRow & { lessonquizid: string; lessonid: string }>;
  /** Link rows carry no time of their own: they count through the question they point at. */
  practicequestions: Array<{ lessonpracticeid: string; questionid: string }>;
  quizquestions: Array<{ lessonquizid: string; questionid: string }>;
  levelquizquestions: Array<{ levelid: string; questionid: string }>;
  learningdocuments: Array<{ lessonlearningid: string; documentid: string }>;
  /** Only the questions and documents written at or after the earliest publication need be given: the rest cannot count. */
  questions: Array<StampedRow & { questionid: string }>;
  documents: Array<StampedRow & { documentid: string }>;
  /** Only the translations written at or after the earliest publication need be given. */
  translations: Array<{ tablename: string; rowid: string; lastupdated?: unknown }>;
  /** A curriculum's baselines (all of them, deleted ones too) and the baseline questions written at or after the earliest publication. */
  baselines: Array<StampedRow & { curriculumbaselineid: string; curriculumid: string }>;
  baselinequestions: Array<StampedRow & { curriculumbaselineid?: string }>;
}

/** Each curriculum's current publication time; absent or null means it has none (never published, or retired). */
export type PublishedAt = ReadonlyMap<string, Date | null>;

export interface TreeStates {
  curriculums: Map<string, NodeState>;
  grades: Map<string, NodeState>;
  levels: Map<string, NodeState>;
  lessons: Map<string, NodeState>;
}

const group = <T>(rows: T[], key: (row: T) => string): Map<string, T[]> => {
  const out = new Map<string, T[]>();
  for (const row of rows) {
    const k = key(row);
    const list = out.get(k);
    if (list === undefined) out.set(k, [row]);
    else list.push(row);
  }
  return out;
};

const worst = (states: NodeState[]): boolean => states.some((s) => s !== "published");

export const treeStates = (rows: TreeRows, publishedat: PublishedAt): TreeStates => {
  const states: TreeStates = { curriculums: new Map(), grades: new Map(), levels: new Map(), lessons: new Map() };

  const gradesIn = group(rows.grades, (r) => r.curriculumid);
  const levelsIn = group(rows.levels, (r) => r.gradeid);
  const lessonsIn = group(rows.lessons, (r) => r.levelid);
  const learningsIn = group(rows.learnings, (r) => r.lessonid);
  const plansIn = group(rows.plans, (r) => r.lessonid);
  const practicesIn = group(rows.practices, (r) => r.lessonid);
  const quizzesIn = group(rows.quizzes, (r) => r.lessonid);
  const practiceLinks = group(rows.practicequestions, (r) => r.lessonpracticeid);
  const quizLinks = group(rows.quizquestions, (r) => r.lessonquizid);
  const levelLinks = group(rows.levelquizquestions, (r) => r.levelid);
  const documentLinks = group(rows.learningdocuments, (r) => r.lessonlearningid);
  const baselinesIn = group(rows.baselines, (r) => r.curriculumid);
  const baselineQuestionsIn = group(rows.baselinequestions, (r) => r.curriculumbaselineid ?? "");
  const questionTime = new Map(rows.questions.map((q) => [q.questionid, rowTime(q)]));
  const documentTime = new Map(rows.documents.map((d) => [d.documentid, rowTime(d)]));
  // the latest time of any translation of a row, by table and row
  const translationTime = new Map<string, number>();
  for (const t of rows.translations) {
    const key = `${t.tablename}:${t.rowid}`;
    translationTime.set(key, Math.max(translationTime.get(key) ?? 0, msOf(t.lastupdated)));
  }

  for (const curriculum of rows.curriculums) {
    const p = publishedat.get(curriculum.curriculumid) ?? null;
    const own = (row: StampedRow, table: string, id: string): "never" | "changed" | "published" => {
      if (p === null) return "never";
      if (atOrAfter(msOf(row.created_at), p.getTime())) return "never";
      return atOrAfter(rowTime(row), p.getTime()) || atOrAfter(translationTime.get(`${table}:${id}`) ?? 0, p.getTime()) ? "changed" : "published";
    };
    const questionChanged = (questionid: string): boolean =>
      p !== null && (atOrAfter(questionTime.get(questionid) ?? 0, p.getTime()) || atOrAfter(translationTime.get(`questions:${questionid}`) ?? 0, p.getTime()));
    const documentChanged = (documentid: string | null | undefined): boolean =>
      p !== null && documentid != null && atOrAfter(documentTime.get(documentid) ?? 0, p.getTime());
    const itemChanged = (row: StampedRow, table: string, id: string): boolean =>
      p !== null && (own(row, table, id) !== "published");

    const gradeStates: NodeState[] = [];
    for (const grade of gradesIn.get(curriculum.curriculumid) ?? []) {
      const levelStates: NodeState[] = [];
      for (const level of levelsIn.get(grade.gradeid) ?? []) {
        const lessonStates: NodeState[] = [];
        for (const lesson of lessonsIn.get(level.levelid) ?? []) {
          let state = own(lesson, "lessons", lesson.lessonid);
          if (state === "published") {
            const lessonid = lesson.lessonid;
            const changed =
              (learningsIn.get(lessonid) ?? []).some(
                (l) =>
                  itemChanged(l, "lessonlearnings", l.lessonlearningid) ||
                  documentChanged(l.documentid) ||
                  (documentLinks.get(l.lessonlearningid) ?? []).some((d) => documentChanged(d.documentid)),
              ) ||
              (plansIn.get(lessonid) ?? []).some((pl) => itemChanged(pl, "lessonplans", pl.lessonplanid) || documentChanged(pl.documentid)) ||
              (practicesIn.get(lessonid) ?? []).some(
                (pr) => itemChanged(pr, "lessonpractices", pr.lessonpracticeid) || (practiceLinks.get(pr.lessonpracticeid) ?? []).some((q) => questionChanged(q.questionid)),
              ) ||
              (quizzesIn.get(lessonid) ?? []).some(
                (qz) => itemChanged(qz, "lessonquizzes", qz.lessonquizid) || (quizLinks.get(qz.lessonquizid) ?? []).some((q) => questionChanged(q.questionid)),
              );
            if (changed) state = "changed";
          }
          states.lessons.set(lesson.lessonid, state);
          lessonStates.push(state);
        }
        let levelState = own(level, "levels", level.levelid);
        if (levelState === "published" && (worst(lessonStates) || (levelLinks.get(level.levelid) ?? []).some((q) => questionChanged(q.questionid)))) {
          levelState = "changed";
        }
        states.levels.set(level.levelid, levelState);
        levelStates.push(levelState);
      }
      let gradeState = own(grade, "grades", grade.gradeid);
      if (gradeState === "published" && worst(levelStates)) gradeState = "changed";
      states.grades.set(grade.gradeid, gradeState);
      gradeStates.push(gradeState);
    }
    let curriculumState = own(curriculum, "curriculums", curriculum.curriculumid);
    // a baseline or one of its questions, new or edited or deleted since the publication, changes the curriculum (never the grades: they hang from it)
    const baselineChanged =
      p !== null &&
      (baselinesIn.get(curriculum.curriculumid) ?? []).some(
        (b) => atOrAfter(rowTime(b), p.getTime()) || (baselineQuestionsIn.get(b.curriculumbaselineid) ?? []).some((q) => atOrAfter(rowTime(q), p.getTime())),
      );
    if (curriculumState === "published" && (worst(gradeStates) || baselineChanged)) curriculumState = "changed";
    states.curriculums.set(curriculum.curriculumid, curriculumState);
  }
  return states;
};
