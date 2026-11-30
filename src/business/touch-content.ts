import { Model, ModelStatic, Transaction, WhereOptions } from "sequelize";

/**
 * Stamps `updated_at` on a row that owns something with no edit time of its own (the question links of a practice, a
 * quiz or a level have no audit columns, and a hard-deleted row leaves none), so that "changed since the publication"
 * on the curriculum tree (curriculum-tree-state.ts) sees the change. The publication hash leaves `updated_at` out
 * (HASH_EXCLUDED), so stamping it changes no publication.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const touchRow = async (model: ModelStatic<Model<any, any>>, where: WhereOptions, transaction?: Transaction): Promise<void> => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (model as any).update({ updated_at: new Date() }, { where, fields: ["updated_at"], transaction });
};
