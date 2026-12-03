import { Model, ModelStatic, Transaction, WhereOptions } from "sequelize";

/**
 * Stamps `updated_at` on a row that owns something with no edit time of its own (the question links of a practice, a
 * quiz or a level have no audit columns, and a hard-deleted row leaves none), so that "changed since the publication"
 * on the curriculum tree (curriculum-tree-state.ts) sees the change. The publication hash leaves `updated_at` out
 * (HASH_EXCLUDED), so stamping it changes no publication.
 *
 * `transaction`: the one the write being stamped runs in, when it has one, so the stamp commits or rolls back with it.
 * `updatedBy`: the editor, for a caller that has one (a row's own edits set `updated_by`; a switch, an order change
 * or a delete of a child is not passed one, so it stays as it was).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const touchRow = async (model: ModelStatic<Model<any, any>>, where: WhereOptions, transaction?: Transaction, updatedBy?: string): Promise<void> => {
  const values = updatedBy === undefined ? { updated_at: new Date() } : { updated_at: new Date(), updated_by: updatedBy };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (model as any).update(values, { where, fields: Object.keys(values), transaction });
};
