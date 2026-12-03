import { ValidationException } from "src/models/ValidationException";
import { ContentFake } from "src/test-support/content-fake";
import { LevelBusiness } from "./level.business";

/**
 * Switching a module (a level) on or off in the admin. The Level list carries the two numbers a confirmation needs (the level's own
 * points and its grade's current total, which counts only the levels that are switched on), and a level cannot be switched off when the
 * grade's other levels that are on would be worth 0 points in total. In-memory tables (ContentFake), no database.
 */
const db = new ContentFake();
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const G1 = id(1), G2 = id(2);
const A = id(11), B = id(12), C = id(13), D = id(14);

const level = (levelid: string) => db.tables.levels.find((r) => r.levelid === levelid)!;
const gradePoints = (gradeid: string) => db.tables.grades.find((r) => r.gradeid === gradeid)?.points;

beforeEach(() => {
  jest.restoreAllMocks();
  db.install();
  // Grade One holds Alpha (1,200 points, on), Bravo (3,800, on) and Charlie (600, off): its total is 5,000, the two that are on.
  db.add("grades", { gradeid: G1, curriculumid: id(3), gradename: "Grade One", gradeorder: 1, gradestatus: true, points: 5000 });
  db.add("grades", { gradeid: G2, curriculumid: id(3), gradename: "Grade Two", gradeorder: 2, gradestatus: true, points: 70 });
  db.add("levels", { levelid: A, gradeid: G1, levelname: "Alpha", levelorder: 1, levelstatus: true, quiz_points: 0, points: 1200 });
  db.add("levels", { levelid: B, gradeid: G1, levelname: "Bravo", levelorder: 2, levelstatus: true, quiz_points: 0, points: 3800 });
  db.add("levels", { levelid: C, gradeid: G1, levelname: "Charlie", levelorder: 3, levelstatus: false, quiz_points: 0, points: 600 });
  db.add("levels", { levelid: D, gradeid: G2, levelname: "Delta", levelorder: 1, levelstatus: true, quiz_points: 0, points: 70 });
});

describe("the Level list carries the points a switch changes", () => {
  it("each row has its own points and its grade's current total, which leaves out a level that is off", async () => {
    const { rows } = await new LevelBusiness().getLevelall({ pageindex: 1, pagesize: 100, filter: [] } as never);
    const byName = Object.fromEntries(rows.map((r) => [r.levelname, r]));
    expect(byName.Alpha).toMatchObject({ points: 1200, gradepoints: 5000 });
    expect(byName.Bravo).toMatchObject({ points: 3800, gradepoints: 5000 });
    // a level that is off still shows its own points (switching it on adds them), and the total it would join
    expect(byName.Charlie).toMatchObject({ points: 600, gradepoints: 5000 });
    expect(byName.Delta).toMatchObject({ points: 70, gradepoints: 70 });
  });

  it("the numbers follow a switch: off lowers the grade's total on the next read, on raises it", async () => {
    await new LevelBusiness().deavtivateLevel(B);
    let { rows } = await new LevelBusiness().getLevelall({ pageindex: 1, pagesize: 100, filter: [] } as never);
    expect(rows.find((r) => r.levelname === "Alpha")).toMatchObject({ points: 1200, gradepoints: 1200 });
    expect(rows.find((r) => r.levelname === "Bravo")).toMatchObject({ points: 3800, gradepoints: 1200 });
    await new LevelBusiness().activateLevel(C);
    ({ rows } = await new LevelBusiness().getLevelall({ pageindex: 1, pagesize: 100, filter: [] } as never));
    expect(rows.find((r) => r.levelname === "Charlie")).toMatchObject({ points: 600, gradepoints: 1800 });
  });
});

describe("a grade must stay worth more than 0 points", () => {
  const refusal = (grade: string, level: string) =>
    `${grade} would be worth 0 points with ${level} switched off. Switch on another module that has lessons first.`;

  it("is refused when no other module is on, with the sentence on the levelid field; the level and the grade's points stay as they were", async () => {
    await new LevelBusiness().deavtivateLevel(B);
    const before = db.snapshot();
    const error = await new LevelBusiness().deavtivateLevel(A).catch((e) => e);
    expect(error).toBeInstanceOf(ValidationException);
    expect(error.getStatus()).toBe(400);
    expect(error.fields).toEqual([{ field: "levelid", message: refusal("Grade One", "Alpha") }]);
    expect(level(A).levelstatus).toBe(true);
    expect(gradePoints(G1)).toBe(1200);
    expect(db.snapshot()).toEqual(before);
  });

  it("is refused for a grade's only level, and the sentence names that grade and level", async () => {
    const error = await new LevelBusiness().deavtivateLevel(D).catch((e) => e);
    expect(error).toBeInstanceOf(ValidationException);
    expect(error.fields[0].message).toBe(refusal("Grade Two", "Delta"));
    expect(level(D).levelstatus).toBe(true);
    expect(gradePoints(G2)).toBe(70);
  });

  it("is refused when the only other module that is on is worth 0 points (a module that is on but has no lessons)", async () => {
    await new LevelBusiness().deavtivateLevel(B);
    level(B).levelstatus = true;
    level(B).points = 0;
    const error = await new LevelBusiness().deavtivateLevel(A).catch((e) => e);
    expect(error).toBeInstanceOf(ValidationException);
    expect(error.fields[0].message).toBe(refusal("Grade One", "Alpha"));
    expect(level(A).levelstatus).toBe(true);
  });

  it("is allowed while another module that is on is worth more than 0 points, and takes the level's points out of the grade's total", async () => {
    expect(await new LevelBusiness().deavtivateLevel(A)).toBe(true);
    expect(level(A).levelstatus).toBe(false);
    expect(gradePoints(G1)).toBe(3800);
  });

  it("is allowed when the module being switched off is worth 0 points and another is worth more", async () => {
    level(A).points = 0;
    expect(await new LevelBusiness().deavtivateLevel(A)).toBe(true);
    expect(level(A).levelstatus).toBe(false);
  });

  it("does not count the level itself, a level that is off, or a level that was deleted as points that stay", async () => {
    await new LevelBusiness().deavtivateLevel(B);
    db.add("levels", { levelid: id(15), gradeid: G1, levelname: "Echo", levelorder: 4, levelstatus: true, quiz_points: 0, points: 10, isdeleted: true });
    const error = await new LevelBusiness().deavtivateLevel(A).catch((e) => e);
    expect(error).toBeInstanceOf(ValidationException);
    expect(level(A).levelstatus).toBe(true);
  });

  it("counts only the level's own grade: a module on in another grade does not allow it", async () => {
    await new LevelBusiness().deavtivateLevel(B);
    expect((await new LevelBusiness().deavtivateLevel(A).catch((e) => e)) instanceof ValidationException).toBe(true);
    expect(level(D).levelstatus).toBe(true);
  });

  it("switching a level that is already off, off again, is a success and changes nothing", async () => {
    const before = db.snapshot();
    expect(await new LevelBusiness().deavtivateLevel(C)).toBe(true);
    expect(db.snapshot()).toEqual(before);
  });

  it("switching off a level that is off in a grade with nothing on (an imported draft) is a success, not a refusal", async () => {
    db.add("grades", { gradeid: id(4), curriculumid: id(3), gradename: "Grade Three", gradeorder: 3, gradestatus: true, points: 0 });
    db.add("levels", { levelid: id(16), gradeid: id(4), levelname: "Foxtrot", levelorder: 1, levelstatus: false, quiz_points: 0, points: 40 });
    expect(await new LevelBusiness().deavtivateLevel(id(16))).toBe(true);
    expect(level(id(16)).levelstatus).toBe(false);
    expect(gradePoints(id(4))).toBe(0);
  });

  it("switching a level on is never refused, whatever else is on", async () => {
    await new LevelBusiness().deavtivateLevel(B);
    expect(await new LevelBusiness().activateLevel(C)).toBe(true);
    expect(await new LevelBusiness().activateLevel(B)).toBe(true);
    expect(await new LevelBusiness().activateLevel(A)).toBe(true);
    expect(gradePoints(G1)).toBe(5600);
  });
});
