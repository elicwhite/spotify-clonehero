import {Kysely, Migrator, SqliteDialect, sql, type Migration} from 'kysely';

import {withTransactionalDdl} from '../transactional-ddl';

const Database = require('better-sqlite3') as new (path: string) => unknown;

const createTable: Migration = {
  async up(db) {
    await db.schema
      .createTable('charts')
      .addColumn('id', 'integer', c => c.primaryKey())
      .execute();
  },
};

/** Fails after its first statement, as a tab closed mid-migration would. */
function addColumnThenFail(fail: {value: boolean}): Migration {
  return {
    async up(db) {
      await db.schema.alterTable('charts').addColumn('name', 'text').execute();
      if (fail.value) throw new Error('interrupted');
      await db.schema
        .createIndex('idx_charts_name')
        .on('charts')
        .column('name')
        .execute();
    },
  };
}

async function columnsOf(db: Kysely<any>, table: string): Promise<string[]> {
  const {rows} = await sql<{name: string}>`
    select name from pragma_table_info(${table})
  `.execute(db);
  return rows.map(r => r.name);
}

it('rolls back a migration that fails halfway, so the next run succeeds', async () => {
  const db = new Kysely<any>({
    dialect: withTransactionalDdl(
      new SqliteDialect({database: new Database(':memory:') as never}),
    ),
  });
  const fail = {value: true};
  const migrator = new Migrator({
    db,
    provider: {
      async getMigrations() {
        return {
          '001_create': createTable,
          '002_add_column': addColumnThenFail(fail),
        };
      },
    },
  });

  try {
    const failed = await migrator.migrateToLatest();
    expect(failed.error).toBeDefined();
    // The whole run rolls back: neither the table from 001 nor the column
    // from 002 survives, so nothing is left for a retry to collide with.
    expect(await columnsOf(db, 'charts')).toEqual([]);

    fail.value = false;
    const retried = await migrator.migrateToLatest();
    expect(retried.error).toBeUndefined();
    expect(await columnsOf(db, 'charts')).toEqual(['id', 'name']);
  } finally {
    await db.destroy();
  }
});
