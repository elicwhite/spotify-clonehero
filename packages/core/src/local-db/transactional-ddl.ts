import {SqliteAdapter, type Dialect, type DialectAdapter} from 'kysely';

/**
 * SQLite rolls back DDL with the rest of a transaction, but Kysely's SQLite
 * adapter reports `supportsTransactionalDdl: false`, so its migrator runs each
 * statement on its own and records the migration only after the last one.
 * A tab closed between those two points leaves a table or column the migration
 * table does not know about, and every later open fails on "already exists" or
 * "duplicate column" until the user resets the database.
 *
 * With this adapter the migrator runs a whole `migrateToLatest` inside one
 * transaction: an interrupted run leaves the database exactly as it was before
 * the run started.
 */
class TransactionalDdlSqliteAdapter extends SqliteAdapter {
  override get supportsTransactionalDdl(): boolean {
    return true;
  }
}

export function withTransactionalDdl(dialect: Dialect): Dialect {
  return {
    createAdapter: (): DialectAdapter => new TransactionalDdlSqliteAdapter(),
    createDriver: () => dialect.createDriver(),
    createQueryCompiler: () => dialect.createQueryCompiler(),
    createIntrospector: db => dialect.createIntrospector(db),
  };
}
