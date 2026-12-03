import { DataTypes, QueryInterface, Transaction } from "sequelize";

/**
 * `contentimports`: one marker row per module (level) the content importer (`npm run seed:dcrs -- --content`) has loaded.
 * Central only. It is never part of a publication, the sync zip, an organisation export or a push to the student API.
 *
 *  - `levelid` primary key (no foreign key: a marker may outlive the level it names).
 *  - `importedat`: when the import finished.
 *  - `markeredit`: the module's latest edit time as read back after that import (NULL when nothing in the module has a time).
 *    The importer refuses a module whose latest edit time is later than this.
 *  - `created_at`, `updated_at`.
 *
 * The table names its character set and collation. Idempotent: created only when missing. `down` drops it.
 */
const TABLE = "contentimports";

const tableExists = async (queryInterface: QueryInterface, transaction: Transaction): Promise<boolean> => {
  const [rows] = await queryInterface.sequelize.query(
    "SELECT TABLE_NAME AS name FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?",
    { replacements: [TABLE], transaction },
  );
  return Array.isArray(rows) && rows.length > 0;
};

module.exports = {
  up: (queryInterface: QueryInterface): Promise<void> =>
    queryInterface.sequelize.transaction(async (transaction: Transaction) => {
      if (await tableExists(queryInterface, transaction)) {
        return;
      }
      await queryInterface.createTable(
        TABLE,
        {
          levelid: { type: DataTypes.STRING(36), allowNull: false, primaryKey: true },
          importedat: { type: DataTypes.DATE(3), allowNull: false },
          markeredit: { type: DataTypes.DATE(3), allowNull: true },
          created_at: { type: DataTypes.DATE, allowNull: false },
          updated_at: { type: DataTypes.DATE, allowNull: false },
        },
        { transaction, charset: "utf8mb4", collate: "utf8mb4_unicode_ci" },
      );
    }),

  down: (queryInterface: QueryInterface): Promise<void> =>
    queryInterface.sequelize.transaction(async (transaction: Transaction) => {
      if (!(await tableExists(queryInterface, transaction))) {
        return;
      }
      await queryInterface.dropTable(TABLE, { transaction });
    }),
};
