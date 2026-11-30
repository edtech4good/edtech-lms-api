import * as Sequelize from "sequelize";
import { DataTypes, Model, Optional } from "sequelize";

/**
 * The marker the content importer leaves on a module (a level) it has loaded: when, and the module's latest edit time as
 * read back right after (`markeredit`). The importer refuses a module edited after that time. Central only: nothing here
 * is published, synced, exported or pushed to the student API. No foreign key: a marker may outlive its level.
 */
export interface contentimportsAttributes {
  levelid: string;
  importedat: Date;
  markeredit?: Date | null;
  created_at?: Date;
  updated_at?: Date;
}

export type contentimportsPk = "levelid";
export type contentimportsId = contentimports[contentimportsPk];
export type contentimportsCreationAttributes = Optional<contentimportsAttributes, "markeredit" | "created_at" | "updated_at">;

export class contentimports extends Model<contentimportsAttributes, contentimportsCreationAttributes> implements contentimportsAttributes {
  levelid!: string;
  importedat!: Date;
  markeredit!: Date | null;
  created_at!: Date;
  updated_at!: Date;

  static initModel(sequelize: Sequelize.Sequelize): typeof contentimports {
    contentimports.init(
      {
        levelid: { type: DataTypes.STRING(36), allowNull: false, primaryKey: true },
        importedat: { type: DataTypes.DATE(3), allowNull: false },
        markeredit: { type: DataTypes.DATE(3), allowNull: true },
      },
      {
        sequelize,
        tableName: "contentimports",
        charset: "utf8mb4",
        collate: "utf8mb4_unicode_ci",
        timestamps: true,
        createdAt: "created_at",
        updatedAt: "updated_at",
        indexes: [{ name: "PRIMARY", unique: true, using: "BTREE", fields: [{ name: "levelid" }] }],
      },
    );
    return contentimports;
  }
}
