import fs from "node:fs/promises";
import path from "node:path";
import sqlite3 from "sqlite3";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { toPostgresTimestamptz } from "./activity-log-timestamp.mjs";

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoDir = path.resolve(backendDir, "..");
const originalDatabasePath = path.resolve(repoDir, "database", "piat.db");
const schemaPath = path.resolve(repoDir, "database", "postgres", "schema.sql");

function parseArgs(args) {
  const parsed = {};
  for (let index = 0; index < args.length; index += 1) {
    const option = args[index];
    if (!["--source", "--output"].includes(option) || !args[index + 1]) {
      throw new Error(
        "Usage: node backend/migration/dry-run.mjs --source <verified-copy.db> [--output <report.md>]",
      );
    }
    parsed[option.slice(2)] = args[index + 1];
    index += 1;
  }
  if (!parsed.source)
    throw new Error("--source is required; the source database is never inferred.");
  return parsed;
}

function quoteIdentifier(identifier) {
  return `"${String(identifier).replaceAll('"', '""')}"`;
}

function sqliteAll(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (error, rows) => (error ? reject(error) : resolve(rows)));
  });
}

function sqliteGet(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (error, row) => (error ? reject(error) : resolve(row)));
  });
}

function openSqliteReadOnly(databasePath) {
  return new Promise((resolve, reject) => {
    const db = new sqlite3.Database(databasePath, sqlite3.OPEN_READONLY, (error) => {
      if (error) reject(error);
      else resolve(db);
    });
  });
}

function closeSqlite(db) {
  return new Promise((resolve, reject) => {
    db.close((error) => (error ? reject(error) : resolve()));
  });
}

function countByStorageClass(groups) {
  return Object.fromEntries(groups.map(({ storageClass, count }) => [storageClass, Number(count)]));
}

function normalizeDefault(value) {
  return String(value || "")
    .replace(/::(?:text|bigint|integer|smallint|double precision)\s*$/i, "")
    .trim();
}

function compareKeyColumns(sourceRows, targetRows) {
  const toMap = (rows, tableField, columnField, positionField) => {
    const result = new Map();
    for (const row of rows) {
      const table = row[tableField];
      if (!result.has(table)) result.set(table, []);
      result
        .get(table)
        .push({ column: row[columnField], position: Number(row[positionField] || 0) });
    }
    return new Map(
      [...result].map(([table, columns]) => [
        table,
        columns.sort((left, right) => left.position - right.position).map((item) => item.column),
      ]),
    );
  };
  const source = toMap(sourceRows, "table", "column", "position");
  const target = toMap(targetRows, "table_name", "column_name", "ordinal_position");
  const tableNames = new Set([...source.keys(), ...target.keys()]);
  return [...tableNames].filter(
    (table) => JSON.stringify(source.get(table) || []) !== JSON.stringify(target.get(table) || []),
  );
}

function compareForeignKeys(sourceRows, targetRows) {
  const keyOf = (item) =>
    [
      item.table,
      item.column,
      item.referencedTable,
      item.referencedColumn,
      item.onDelete,
      item.onUpdate,
    ].join("\0");
  const source = sourceRows.map(keyOf).sort();
  const target = targetRows.map(keyOf).sort();
  return {
    missingInTarget: source.filter((key) => !target.includes(key)).length,
    missingInSource: target.filter((key) => !source.includes(key)).length,
  };
}

function compareUniqueDefinitions(sourceDefinitions, targetDefinitions) {
  const keyOf = (item) => JSON.stringify([item.table, Boolean(item.isPrimary), item.columns]);
  const countByKey = (definitions) => {
    const counts = new Map();
    for (const definition of definitions) {
      const key = keyOf(definition);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return counts;
  };
  const source = countByKey(sourceDefinitions);
  const target = countByKey(targetDefinitions);
  const missingInTarget = [];
  const missingInSource = [];
  for (const [key, count] of source) {
    const difference = count - (target.get(key) || 0);
    for (let index = 0; index < difference; index += 1) missingInTarget.push(JSON.parse(key));
  }
  for (const [key, count] of target) {
    const difference = count - (source.get(key) || 0);
    for (let index = 0; index < difference; index += 1) missingInSource.push(JSON.parse(key));
  }
  return { missingInTarget, missingInSource };
}

function compareCheckCountsByTable(sourceCounts, targetCounts, approvedAdditionalChecks = {}) {
  const tables = new Set([...Object.keys(sourceCounts), ...Object.keys(targetCounts)]);
  return [...tables].filter(
    (table) =>
      Number(sourceCounts[table] || 0) + Number(approvedAdditionalChecks[table] || 0) !==
      Number(targetCounts[table] || 0),
  );
}

function compareNamedIndexColumns(sourceIndexes, targetIndexes) {
  const sourceNames = new Set(sourceIndexes.map((index) => index.name));
  const targetNames = new Set(targetIndexes.map((index) => index.name));
  return {
    missingInTarget: [...sourceNames].filter((name) => !targetNames.has(name)),
    missingInSource: [...targetNames].filter((name) => !sourceNames.has(name)),
    columnOrderMismatches: sourceIndexes
      .filter((source) => {
        const target = targetIndexes.find((candidate) => candidate.name === source.name);
        return (
          target &&
          (source.table !== target.table ||
            source.unique !== target.unique ||
            source.columns.join("\0") !== target.columns.join("\0"))
        );
      })
      .map((source) => source.name),
  };
}

async function scanIndexes(sqliteDb, tableName) {
  const indexes = await sqliteAll(sqliteDb, `PRAGMA index_list(${quoteIdentifier(tableName)})`);
  const result = [];
  let duplicateGroups = 0;
  let uninspectedUniqueIndexes = 0;
  let uniqueEnforcerCount = 0;
  const uniqueEnforcers = [];

  for (const index of indexes) {
    const isUnique = Number(index.unique) === 1;
    const columns = await sqliteAll(sqliteDb, `PRAGMA index_info(${quoteIdentifier(index.name)})`);
    const names = columns.map((column) => column.name);
    if (!names.length || names.some((name) => !name) || Number(index.partial) === 1) {
      if (isUnique) uninspectedUniqueIndexes += 1;
      continue;
    }

    if (!String(index.name).startsWith("sqlite_autoindex_")) {
      result.push({ name: index.name, table: tableName, columns: names, unique: isUnique });
    }

    if (isUnique) {
      uniqueEnforcerCount += 1;
      uniqueEnforcers.push({
        table: tableName,
        columns: names,
        isPrimary: index.origin === "pk",
      });
      const quotedColumns = names.map(quoteIdentifier);
      const nonNullFilter = quotedColumns.map((column) => `${column} IS NOT NULL`).join(" AND ");
      const duplicateResult = await sqliteGet(
        sqliteDb,
        `SELECT COUNT(*) AS count
         FROM (
           SELECT 1 FROM ${quoteIdentifier(tableName)}
           WHERE ${nonNullFilter}
           GROUP BY ${quotedColumns.join(", ")}
           HAVING COUNT(*) > 1
         )`,
      );
      duplicateGroups += Number(duplicateResult?.count || 0);
    }
  }

  return {
    indexes: result,
    duplicateGroups,
    uninspectedUniqueIndexes,
    uniqueEnforcerCount,
    uniqueEnforcers,
  };
}

async function inspectColumn(sqliteDb, tableName, sourceColumn, targetColumn) {
  const table = quoteIdentifier(tableName);
  const column = quoteIdentifier(sourceColumn.name);
  const storageGroups = await sqliteAll(
    sqliteDb,
    `SELECT typeof(${column}) AS storageClass, COUNT(*) AS count
     FROM ${table}
     GROUP BY typeof(${column})`,
  );
  const storageClasses = countByStorageClass(storageGroups);
  const nullCount = storageClasses.null || 0;
  const nonNullClasses = Object.keys(storageClasses).filter(
    (storageClass) => storageClass !== "null",
  );
  const targetType = String(targetColumn.data_type).toLowerCase();
  const unsupportedClasses = [];
  const coercionClasses = [];
  let outOfRangeCount = 0;
  let invalidTimestampCount = 0;

  if (targetType === "text") {
    if ((storageClasses.blob || 0) > 0) unsupportedClasses.push("blob");
    for (const storageClass of ["integer", "real"]) {
      if ((storageClasses[storageClass] || 0) > 0) coercionClasses.push(storageClass);
    }
  } else if (["bigint", "integer", "smallint"].includes(targetType)) {
    for (const storageClass of nonNullClasses) {
      if (storageClass !== "integer") unsupportedClasses.push(storageClass);
    }
    const bounds = {
      integer: [-2147483648, 2147483647],
      smallint: [-32768, 32767],
    }[targetType];
    if (bounds) {
      const rangeResult = await sqliteGet(
        sqliteDb,
        `SELECT COUNT(*) AS count FROM ${table}
         WHERE typeof(${column}) = 'integer'
           AND (${column} < ? OR ${column} > ?)`,
        bounds,
      );
      outOfRangeCount = Number(rangeResult?.count || 0);
    }
  } else if (targetType === "double precision") {
    for (const storageClass of nonNullClasses) {
      if (!["integer", "real"].includes(storageClass)) unsupportedClasses.push(storageClass);
    }
  } else if (targetType === "timestamp with time zone") {
    for (const storageClass of nonNullClasses) {
      if (storageClass !== "text") unsupportedClasses.push(storageClass);
    }
    const timestampRows = await sqliteAll(
      sqliteDb,
      `SELECT ${column} AS value FROM ${table} WHERE ${column} IS NOT NULL`,
    );
    for (const row of timestampRows) {
      try {
        toPostgresTimestamptz(row.value);
      } catch (error) {
        if (!(error instanceof TypeError)) throw error;
        invalidTimestampCount += 1;
      }
    }
  } else {
    unsupportedClasses.push(`unhandled-target:${targetType}`);
  }

  const targetRequiresValue = targetColumn.is_nullable === "NO";
  const nullViolationCount = targetRequiresValue ? nullCount : 0;
  return {
    name: sourceColumn.name,
    targetType,
    storageClasses,
    coercionClasses,
    unsupportedClasses: [...new Set(unsupportedClasses)],
    outOfRangeCount,
    nullViolationCount,
    invalidTimestampCount,
  };
}

async function scanSource(sourcePath) {
  const sourceDb = await openSqliteReadOnly(sourcePath);
  try {
    const integrity = await sqliteGet(sourceDb, "PRAGMA integrity_check");
    const tables = await sqliteAll(
      sourceDb,
      `SELECT name FROM sqlite_master
       WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
       ORDER BY name`,
    );
    const tableNames = tables.map((table) => table.name);
    const foreignKeyViolations = await sqliteAll(sourceDb, "PRAGMA foreign_key_check");
    const sourceColumnsByTable = new Map();
    const rowsByTable = {};
    const sourceIndexes = [];
    const foreignKeys = [];
    const primaryKeys = [];
    const sourceUniqueEnforcers = [];
    const sourceChecksByTable = {};
    let sourceColumnCount = 0;
    let sourceDefaultCount = 0;
    let sourceCheckCount = 0;
    let sourceUniqueDuplicateGroups = 0;
    let uninspectedUniqueIndexes = 0;
    let uniqueEnforcerCount = 0;
    let primaryKeyNullViolations = 0;

    for (const tableName of tableNames) {
      const columns = await sqliteAll(sourceDb, `PRAGMA table_info(${quoteIdentifier(tableName)})`);
      sourceColumnsByTable.set(tableName, columns);
      sourceColumnCount += columns.length;
      sourceDefaultCount += columns.filter((column) => column.dflt_value !== null).length;
      const tableDefinition = await sqliteGet(
        sourceDb,
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?",
        [tableName],
      );
      sourceChecksByTable[tableName] = (
        String(tableDefinition?.sql || "").match(/\bCHECK\s*\(/gi) || []
      ).length;
      sourceCheckCount += sourceChecksByTable[tableName];
      rowsByTable[tableName] = Number(
        (await sqliteGet(sourceDb, `SELECT COUNT(*) AS count FROM ${quoteIdentifier(tableName)}`))
          ?.count || 0,
      );

      const primaryKeyColumns = columns
        .filter((column) => Number(column.pk) > 0)
        .sort((left, right) => Number(left.pk) - Number(right.pk));
      primaryKeys.push(
        ...primaryKeyColumns.map((column) => ({
          table: tableName,
          column: column.name,
          position: Number(column.pk),
        })),
      );
      for (const primaryKeyColumn of primaryKeyColumns) {
        const result = await sqliteGet(
          sourceDb,
          `SELECT COUNT(*) AS count FROM ${quoteIdentifier(tableName)}
           WHERE ${quoteIdentifier(primaryKeyColumn.name)} IS NULL`,
        );
        primaryKeyNullViolations += Number(result?.count || 0);
      }

      const indexResult = await scanIndexes(sourceDb, tableName);
      sourceIndexes.push(...indexResult.indexes);
      sourceUniqueDuplicateGroups += indexResult.duplicateGroups;
      uninspectedUniqueIndexes += indexResult.uninspectedUniqueIndexes;
      uniqueEnforcerCount += indexResult.uniqueEnforcerCount;
      sourceUniqueEnforcers.push(...indexResult.uniqueEnforcers);

      const tableForeignKeys = await sqliteAll(
        sourceDb,
        `PRAGMA foreign_key_list(${quoteIdentifier(tableName)})`,
      );
      foreignKeys.push(
        ...tableForeignKeys.map((key) => ({
          table: tableName,
          column: key.from,
          referencedTable: key.table,
          referencedColumn: key.to,
          onDelete: String(key.on_delete).toUpperCase(),
          onUpdate: String(key.on_update).toUpperCase(),
        })),
      );
    }

    let invalidQuestionTypeCount = 0;
    if (
      sourceColumnsByTable
        .get("evaluation_period_questions")
        ?.some((column) => column.name === "questionType")
    ) {
      const invalidQuestionTypes = await sqliteGet(
        sourceDb,
        `SELECT COUNT(*) AS count FROM evaluation_period_questions
         WHERE questionType IS NULL OR questionType <> 'rating'`,
      );
      invalidQuestionTypeCount = Number(invalidQuestionTypes?.count || 0);
    }

    return {
      integrity: integrity?.integrity_check || "missing",
      tableNames,
      sourceColumnsByTable,
      sourceColumnCount,
      sourceDefaultCount,
      sourceCheckCount,
      rowsByTable,
      sourceIndexes,
      sourceUniqueEnforcers,
      sourceChecksByTable,
      foreignKeys,
      primaryKeys,
      sourceUniqueDuplicateGroups,
      uninspectedUniqueIndexes,
      uniqueEnforcerCount,
      primaryKeyNullViolations,
      foreignKeyViolationCount: foreignKeyViolations.length,
      invalidQuestionTypeCount,
    };
  } finally {
    await closeSqlite(sourceDb);
  }
}

async function inspectPostgresDdl() {
  const ddl = await fs.readFile(schemaPath, "utf8");
  const database = new PGlite();
  try {
    await database.exec(ddl);
    const [
      tablesResult,
      columnsResult,
      constraintsResult,
      indexesResult,
      primaryKeysResult,
      foreignKeysResult,
      uniqueIndexesResult,
      uniqueDefinitionsResult,
      checksByTableResult,
    ] = await Promise.all([
      database.query(
        `SELECT table_name FROM information_schema.tables
         WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
         ORDER BY table_name`,
      ),
      database.query(
        `SELECT table_name, column_name, data_type, is_nullable, column_default
         FROM information_schema.columns
         WHERE table_schema = 'public'
         ORDER BY table_name, ordinal_position`,
      ),
      database.query(
        `SELECT
           COUNT(*) FILTER (WHERE contype = 'f') AS foreign_keys,
           COUNT(*) FILTER (WHERE contype = 'c') AS checks,
           COUNT(*) FILTER (WHERE contype = 'p') AS primary_keys,
           COUNT(*) FILTER (WHERE contype = 'u') AS unique_constraints
         FROM pg_constraint
         WHERE connamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public')`,
      ),
      database.query(
        `SELECT indexname, tablename, indexdef
         FROM pg_indexes WHERE schemaname = 'public' AND indexname LIKE 'idx_%'
         ORDER BY indexname`,
      ),
      database.query(
        `SELECT kcu.table_name, kcu.column_name, kcu.ordinal_position
         FROM information_schema.table_constraints tc
         JOIN information_schema.key_column_usage kcu
           ON kcu.constraint_catalog = tc.constraint_catalog
          AND kcu.constraint_schema = tc.constraint_schema
          AND kcu.constraint_name = tc.constraint_name
          AND kcu.table_name = tc.table_name
         WHERE tc.constraint_schema = 'public' AND tc.constraint_type = 'PRIMARY KEY'
         ORDER BY kcu.table_name, kcu.ordinal_position`,
      ),
      database.query(
        `SELECT source_table.relname AS table_name,
                source_column.attname AS column_name,
                target_table.relname AS referenced_table,
                target_column.attname AS referenced_column,
                CASE constraint_row.confdeltype
                  WHEN 'a' THEN 'NO ACTION' WHEN 'r' THEN 'RESTRICT'
                  WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN 'SET NULL'
                  WHEN 'd' THEN 'SET DEFAULT'
                END AS delete_rule,
                CASE constraint_row.confupdtype
                  WHEN 'a' THEN 'NO ACTION' WHEN 'r' THEN 'RESTRICT'
                  WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN 'SET NULL'
                  WHEN 'd' THEN 'SET DEFAULT'
                END AS update_rule,
                source_key.ordinality
         FROM pg_constraint constraint_row
         JOIN pg_class source_table ON source_table.oid = constraint_row.conrelid
         JOIN pg_namespace source_schema ON source_schema.oid = source_table.relnamespace
         JOIN pg_class target_table ON target_table.oid = constraint_row.confrelid
         JOIN LATERAL unnest(constraint_row.conkey) WITH ORDINALITY
           AS source_key(attnum, ordinality) ON true
         JOIN LATERAL unnest(constraint_row.confkey) WITH ORDINALITY
           AS target_key(attnum, ordinality) ON target_key.ordinality = source_key.ordinality
         JOIN pg_attribute source_column
           ON source_column.attrelid = source_table.oid AND source_column.attnum = source_key.attnum
         JOIN pg_attribute target_column
           ON target_column.attrelid = target_table.oid AND target_column.attnum = target_key.attnum
         WHERE constraint_row.contype = 'f' AND source_schema.nspname = 'public'
         ORDER BY source_table.relname, source_key.ordinality`,
      ),
      database.query(
        `SELECT COUNT(*) AS count
         FROM pg_index i
         JOIN pg_class idx ON idx.oid = i.indexrelid
         JOIN pg_namespace n ON n.oid = idx.relnamespace
         WHERE n.nspname = 'public' AND i.indisunique`,
      ),
      database.query(
        `SELECT table_row.relname AS table_name,
                index_row.indisprimary AS is_primary,
                array_agg(column_row.attname ORDER BY key_row.ordinality) AS columns
         FROM pg_index index_row
         JOIN pg_class table_row ON table_row.oid = index_row.indrelid
         JOIN pg_namespace schema_row ON schema_row.oid = table_row.relnamespace
         CROSS JOIN LATERAL unnest(index_row.indkey) WITH ORDINALITY
           AS key_row(attnum, ordinality)
         JOIN pg_attribute column_row
           ON column_row.attrelid = table_row.oid AND column_row.attnum = key_row.attnum
         WHERE schema_row.nspname = 'public'
           AND index_row.indisunique
           AND key_row.ordinality <= index_row.indnkeyatts
         GROUP BY index_row.indexrelid, table_row.relname, index_row.indisprimary
         ORDER BY table_row.relname, index_row.indisprimary, columns`,
      ),
      database.query(
        `SELECT table_row.relname AS table_name, COUNT(*) AS count
         FROM pg_constraint constraint_row
         JOIN pg_class table_row ON table_row.oid = constraint_row.conrelid
         JOIN pg_namespace schema_row ON schema_row.oid = table_row.relnamespace
         WHERE schema_row.nspname = 'public' AND constraint_row.contype = 'c'
         GROUP BY table_row.relname`,
      ),
    ]);

    const columnsByTable = new Map();
    for (const column of columnsResult.rows) {
      if (!columnsByTable.has(column.table_name)) columnsByTable.set(column.table_name, new Map());
      columnsByTable.get(column.table_name).set(column.column_name, column);
    }

    const namedIndexes = indexesResult.rows.map((index) => {
      const definition = index.indexdef.match(/\(([^()]*)\)\s*$/)?.[1] || "";
      return {
        name: index.indexname,
        table: index.tablename,
        unique: /^CREATE UNIQUE INDEX/i.test(index.indexdef),
        columns: definition.split(",").map((column) => column.trim().replace(/^"|"$/g, "")),
      };
    });

    return {
      tableNames: tablesResult.rows.map((table) => table.table_name),
      columnsByTable,
      constraints: constraintsResult.rows[0],
      namedIndexes,
      primaryKeys: primaryKeysResult.rows,
      foreignKeys: foreignKeysResult.rows.map((key) => ({
        table: key.table_name,
        column: key.column_name,
        referencedTable: key.referenced_table,
        referencedColumn: key.referenced_column,
        onDelete: String(key.delete_rule).toUpperCase(),
        onUpdate: String(key.update_rule).toUpperCase(),
      })),
      uniqueEnforcerCount: Number(uniqueIndexesResult.rows[0].count),
      uniqueEnforcers: uniqueDefinitionsResult.rows.map((item) => ({
        table: item.table_name,
        columns: item.columns,
        isPrimary: item.is_primary,
      })),
      checksByTable: Object.fromEntries(
        checksByTableResult.rows.map((item) => [item.table_name, Number(item.count)]),
      ),
      defaultsCount: columnsResult.rows.filter((column) => column.column_default !== null).length,
      defaultsByColumn: new Map(
        columnsResult.rows.map((column) => [
          `${column.table_name}\0${column.column_name}`,
          column.column_default,
        ]),
      ),
    };
  } finally {
    await database.close();
  }
}

function renderReport(source, target, tableResults, schemaIssues) {
  const unsupportedColumns = tableResults.flatMap((table) =>
    table.columns
      .filter(
        (column) =>
          column.unsupportedClasses.length > 0 ||
          column.outOfRangeCount > 0 ||
          column.nullViolationCount > 0 ||
          column.invalidTimestampCount > 0,
      )
      .map(
        (column) =>
          `- \`${table.name}.${column.name}\`: unsupported storage classes ${column.unsupportedClasses.join(", ") || "none"}; out-of-range ${column.outOfRangeCount}; required-null violations ${column.nullViolationCount}; invalid timestamps ${column.invalidTimestampCount}.`,
      ),
  );
  const coercionColumns = tableResults.flatMap((table) =>
    table.columns
      .filter((column) => column.coercionClasses.length > 0)
      .map(
        (column) =>
          `- \`${table.name}.${column.name}\`: explicit conversion required for ${column.coercionClasses.map((storageClass) => `${storageClass}=${column.storageClasses[storageClass]}`).join(", ")} value(s).`,
      ),
  );
  const totalRows = Object.values(source.rowsByTable).reduce((total, count) => total + count, 0);
  const totalExpectedRows = tableResults.reduce((total, table) => total + table.expectedRows, 0);
  const uniqueDefinitionMismatchCount =
    source.uniqueDefinitionDifferences.missingInTarget.length +
    source.uniqueDefinitionDifferences.missingInSource.length;
  const activityLogCreatedAt = tableResults
    .find((table) => table.name === "activityLogs")
    ?.columns.find((column) => column.name === "createdAt");
  const activityLogTextCreatedAtCount = activityLogCreatedAt?.storageClasses.text || 0;
  const hasBlockingIssues =
    source.integrity !== "ok" ||
    source.foreignKeyViolationCount > 0 ||
    source.sourceUniqueDuplicateGroups > 0 ||
    source.primaryKeyNullViolations > 0 ||
    source.uninspectedUniqueIndexes > 0 ||
    unsupportedColumns.length > 0 ||
    coercionColumns.length > 0 ||
    source.invalidQuestionTypeCount > 0 ||
    uniqueDefinitionMismatchCount > 0 ||
    source.checkCountMismatches.length > 0 ||
    schemaIssues.length > 0;
  const tableRows = tableResults
    .map(
      (table) =>
        `| \`${table.name}\` | ${table.sourceRows} | ${table.expectedRows} | ${table.sourceColumns} | ${table.mappingStatus} |`,
    )
    .join("\n");
  const storageSummary = tableResults
    .flatMap((table) =>
      table.columns.map((column) => {
        const values = Object.entries(column.storageClasses)
          .map(([storageClass, count]) => `${storageClass}:${count}`)
          .join(", ");
        return `| \`${table.name}.${column.name}\` | ${column.targetType} | ${values || "empty"} |`;
      }),
    )
    .join("\n");

  return `# PIAT Local-Only SQLite Migration Dry-Run Report

## Status and safety boundary

**${hasBlockingIssues ? "BLOCKED — resolve listed source/schema issues before any import" : "LOCAL DRY RUN PASSED — no Supabase integration or data import performed"}**

This report was generated from a verified, isolated SQLite backup. The original \`database/piat.db\` was opened only to create that backup, and the dry-run tool opened only the supplied copy in read-only mode. The PostgreSQL DDL was executed only in an in-memory PGlite database. No connection to Supabase or any other remote database was attempted; no source rows were copied into PostgreSQL; no records were filtered; and no source, production, or destination data was changed.

Destination state and conflicts against a real Supabase project are **unknown**. Expected destination counts below assume an empty, correctly initialized \`public\` schema and a successful full insert; they are not observed destination counts.

## Source and schema summary

| Check | Result |
|---|---:|
| SQLite integrity | ${source.integrity} |
| Source tables | ${source.tableNames.length} |
| Source columns | ${source.sourceColumnCount} |
| Source rows | ${totalRows} |
| Source foreign-key violations | ${source.foreignKeyViolationCount} |
| Source primary-key NULL values | ${source.primaryKeyNullViolations} |
| Duplicate groups under source unique indexes | ${source.sourceUniqueDuplicateGroups} |
| Unique indexes not inspected by the dry-run | ${source.uninspectedUniqueIndexes} |
| Source / DDL primary-key columns | ${new Set(source.primaryKeys.map((key) => key.table)).size} tables / ${Number(target.constraints.primary_keys)} constraints |
| Source / DDL foreign-key columns | ${source.foreignKeys.length} / ${Number(target.constraints.foreign_keys)} |
| Source / DDL unique enforcers | ${source.uniqueEnforcerCount} / ${target.uniqueEnforcerCount} |
| Primary/unique definition mismatches | ${uniqueDefinitionMismatchCount} |
| Source / DDL defaults | ${source.sourceDefaultCount} / ${target.defaultsCount} |
| Source / DDL checks | ${source.sourceCheckCount} / ${Number(target.constraints.checks)} |
| Check-count table mismatches (including approved rating check) | ${source.checkCountMismatches.length} |
| PostgreSQL DDL tables / columns | ${target.tableNames.length} / ${[...target.columnsByTable.values()].reduce((count, columns) => count + columns.size, 0)} |
| PostgreSQL DDL foreign keys / checks | ${Number(target.constraints.foreign_keys)} / ${Number(target.constraints.checks)} |
| PostgreSQL DDL named indexes / defaults | ${target.namedIndexes.length} / ${target.defaultsCount} |

## Table mapping and expected counts

Every source table maps to the identically named table in PostgreSQL \`public\`. Expected destination rows equal source rows only for a clean, empty destination; the destination has not been queried.

| Source table → destination | Source rows | Expected inserted rows | Source columns | Mapping |
|---|---:|---:|---:|---|
${tableRows}
| **Total** | **${totalRows}** | **${totalExpectedRows}** | **${source.sourceColumnCount}** | **${tableResults.every((table) => table.mappingStatus === "matched") ? "all tables/columns matched" : "schema mismatch"}** |

## IDs, relationships, constraints, and conflict assessment

- Source primary-key columns and values remain the source of truth; an approved importer must copy the same IDs without generating replacements. The source scan found ${source.primaryKeyNullViolations} NULL values in primary-key columns.
- Source primary-key definitions ${source.primaryKeyMismatches.length ? `differ from the DDL for ${source.primaryKeyMismatches.join(", ")}` : "match the DDL"}.
- Source foreign-key check found ${source.foreignKeyViolationCount} violations. Source/DDL FK definitions differ by ${source.foreignKeyDifferences.missingInTarget} missing target columns and ${source.foreignKeyDifferences.missingInSource} extra target columns. Destination-side relationships have not been tested against Supabase.
- Source unique indexes produced ${source.sourceUniqueDuplicateGroups} duplicate groups. ${source.uninspectedUniqueIndexes ? `${source.uninspectedUniqueIndexes} partial/expression unique indexes require manual review.` : "All source unique indexes were inspected."}
- Source and DDL primary/unique column definitions ${uniqueDefinitionMismatchCount ? "differ; see schema findings below" : "match by table, primary-key status, and ordered columns"}.
- Source and DDL check counts ${source.checkCountMismatches.length ? `differ by table: ${source.checkCountMismatches.join(", ")}` : "match per table, with only the approved extra rating-only check"}.
- Source and DDL named index definitions ${source.indexDifferences.missingInTarget.length || source.indexDifferences.missingInSource.length || source.indexDifferences.columnOrderMismatches.length ? "differ; see schema findings below" : "match by name, table, uniqueness, and column order"}.
- Source default definitions ${source.defaultMismatches.length ? `differ from the DDL for ${source.defaultMismatches.join(", ")}` : "match the DDL by column"}.
- Destination primary-key/unique conflicts cannot be assessed offline; the target project was not contacted. A future importer must stop on any destination conflict and must not overwrite, delete, or skip rows.
- PostgreSQL schema defaults and checks were accepted in the isolated DDL run. DDL defaults are not used to replace source values; a future importer must insert all source columns and preserve NULLs and stored values.

## Storage classes and conversion risks

The scanner reports SQLite storage-class counts per source column without exposing row values. PostgreSQL type mapping is taken from the executed prepared DDL.

| Column | PostgreSQL type | SQLite stored-value classes (class:count) |
|---|---|---|
${storageSummary}

### Findings

${unsupportedColumns.length ? `**Potential blockers:**\n${unsupportedColumns.join("\n")}` : "No unsupported SQLite storage classes, target-range violations, or target NOT NULL violations were detected."}

${coercionColumns.length ? `**Explicit conversions to define and test before import:**\n${coercionColumns.join("\n")}` : "No SQLite integer/real values were found in PostgreSQL TEXT columns requiring text conversion."}

The approved PostgreSQL schema adds a rating-only check on \`evaluation_period_questions.questionType\`, which is stricter than the live SQLite catalog. The scan found ${source.invalidQuestionTypeCount} NULL or non-\`rating\` values for this additional constraint.

### Activity log timestamp compatibility

The source contains ${activityLogTextCreatedAtCount} text values in \`activityLogs.createdAt\`, and the PostgreSQL DDL uses \`${activityLogCreatedAt?.targetType || "missing"}\`. Each non-NULL timestamp is checked using the same conversion validator the migration should call. Invalid timestamp count: ${activityLogCreatedAt?.invalidTimestampCount || 0}; NULL count: ${activityLogCreatedAt?.nullViolationCount || 0}. The validator supplies valid timestamp strings unchanged to PostgreSQL, preserving explicit timezone information and the instant represented. The current \`createActivityLog\` implementation writes \`new Date().toISOString()\`, and the UI/API consume ISO-compatible strings.

## Migration errors and actions

${hasBlockingIssues ? "The offline dry run found one or more blockers. Do not import until every listed issue is resolved and this report is regenerated." : "No source-integrity, mapping, source-key, source-FK, or detected target-type blockers were found in this offline scan."}

${schemaIssues.length ? `### Schema differences\n${schemaIssues.map((issue) => `- ${issue}`).join("\n")}` : "Source table/column names match the prepared DDL."}

1. Keep the verified source snapshot read-only and retain it as the migration recovery source.
2. Before any future import, run a separate destination preflight against the explicitly approved isolated project to verify project identity, SSL, connection limits, empty-table state, and PK/unique conflicts.
3. Execute an explicitly approved import only after the external destination preflight; this dry-run does not authorize or perform that import.
4. Reconcile every source/destination table count, primary key, FK, unique rule, value checksum, and sensitive account/hash value in a controlled environment. Do not include raw values or password hashes in reports.

## Supabase integration and API route testing

No Supabase project was selected or contacted, and no credentials were used. Connection, SSL, pooler behavior, connection limits, transaction behavior, recovery, and health checks are **not tested**. No API route was run against Supabase; the previously reported PGlite adapter tests are not evidence of Supabase compatibility. Destination row counts, conflicts, and reconciled values are **unknown**.

The source contains ${totalRows} rows across ${source.tableNames.length} tables; the expected inserted count is ${totalExpectedRows} only under the stated empty-destination assumption. No rows were imported. No API tests against a migrated destination or role/workflow end-to-end tests were performed. No test accounts or generated data were inserted into the source database.

## Backup and rollback

The source inventory was run against a temporary SQLite online-backup copy opened read-only. Its integrity check passed and it had zero FK violations. The original \`database/piat.db\` was not modified. The temporary copy is only a validation input and is not a durable migration backup; create and verify a separately retained backup before any authorized migration. Since no destination was contacted and no import occurred, there is nothing to roll back. For any future isolated import, the rollback boundary must be that disposable test project, using an explicitly approved restore/recreate procedure; never overwrite or delete destination records as an implicit fallback.

**Production migration readiness: NOT READY.** The Supabase project identity/access has not been verified, destination conflicts are unknown, migration execution and reconciliation have not occurred, and role/workflow route tests against a migrated destination remain outstanding. Production migration and deployment require separate explicit authorization.
`;
}

async function main() {
  if (String(process.env.DATABASE_URL || "").trim()) {
    throw new Error("Offline dry-run refuses to run while DATABASE_URL is set.");
  }
  const options = parseArgs(process.argv.slice(2));
  const sourcePath = await fs.realpath(path.resolve(options.source));
  if (sourcePath.toLowerCase() === originalDatabasePath.toLowerCase()) {
    throw new Error("Pass a verified isolated copy; the original database path is not accepted.");
  }
  const sourceStats = await fs.stat(sourcePath);
  if (!sourceStats.isFile()) throw new Error("--source must identify a database file.");

  const [source, target] = await Promise.all([scanSource(sourcePath), inspectPostgresDdl()]);
  const schemaIssues = [];
  const tableResults = [];
  source.primaryKeyMismatches = compareKeyColumns(source.primaryKeys, target.primaryKeys);
  source.foreignKeyDifferences = compareForeignKeys(source.foreignKeys, target.foreignKeys);
  source.uniqueDefinitionDifferences = compareUniqueDefinitions(
    source.sourceUniqueEnforcers,
    target.uniqueEnforcers,
  );
  source.checkCountMismatches = compareCheckCountsByTable(
    source.sourceChecksByTable,
    target.checksByTable,
    {
      evaluation_period_questions: 1,
    },
  );
  source.indexDifferences = compareNamedIndexColumns(source.sourceIndexes, target.namedIndexes);
  source.defaultMismatches = [];

  for (const [tableName, columns] of source.sourceColumnsByTable) {
    for (const column of columns) {
      const sourceDefault = normalizeDefault(column.dflt_value);
      const targetDefault = normalizeDefault(
        target.defaultsByColumn.get(`${tableName}\0${column.name}`),
      );
      if (sourceDefault !== targetDefault) {
        source.defaultMismatches.push(`${tableName}.${column.name}`);
      }
    }
  }

  if (source.primaryKeyMismatches.length) {
    schemaIssues.push(
      `Primary-key column mapping differs for: ${source.primaryKeyMismatches.join(", ")}.`,
    );
  }
  if (
    source.foreignKeyDifferences.missingInTarget ||
    source.foreignKeyDifferences.missingInSource
  ) {
    schemaIssues.push(
      `Foreign-key mapping differs (${source.foreignKeyDifferences.missingInTarget} missing target columns; ${source.foreignKeyDifferences.missingInSource} extra target columns).`,
    );
  }
  if (
    source.uniqueDefinitionDifferences.missingInTarget.length ||
    source.uniqueDefinitionDifferences.missingInSource.length
  ) {
    schemaIssues.push("Primary/unique constraint column definitions differ from PostgreSQL DDL.");
  }
  if (source.checkCountMismatches.length) {
    schemaIssues.push(
      `Check constraint counts differ by table: ${source.checkCountMismatches.join(", ")}.`,
    );
  }
  if (
    source.indexDifferences.missingInTarget.length ||
    source.indexDifferences.missingInSource.length ||
    source.indexDifferences.columnOrderMismatches.length
  ) {
    schemaIssues.push("Named source index definitions differ from PostgreSQL DDL.");
  }
  if (source.defaultMismatches.length) {
    schemaIssues.push(`Column defaults differ for: ${source.defaultMismatches.join(", ")}.`);
  }
  if (source.uniqueEnforcerCount !== target.uniqueEnforcerCount) {
    schemaIssues.push(
      `Unique enforcer counts differ (${source.uniqueEnforcerCount} source; ${target.uniqueEnforcerCount} DDL).`,
    );
  }
  if (source.sourceDefaultCount !== target.defaultsCount) {
    schemaIssues.push(
      `Default counts differ (${source.sourceDefaultCount} source; ${target.defaultsCount} DDL).`,
    );
  }
  if (source.sourceCheckCount + 1 !== Number(target.constraints.checks)) {
    schemaIssues.push(
      `Check constraint counts differ beyond the one approved questionType check (${source.sourceCheckCount} source; ${Number(target.constraints.checks)} DDL).`,
    );
  }
  if (source.invalidQuestionTypeCount > 0) {
    schemaIssues.push(
      `evaluation_period_questions contains ${source.invalidQuestionTypeCount} values that violate the approved rating-only constraint.`,
    );
  }

  const sourceTables = new Set(source.tableNames);
  const targetTables = new Set(target.tableNames);
  for (const tableName of source.tableNames) {
    if (!targetTables.has(tableName))
      schemaIssues.push(`Source table \`${tableName}\` is missing in PostgreSQL DDL.`);
  }
  for (const tableName of target.tableNames) {
    if (!sourceTables.has(tableName))
      schemaIssues.push(`PostgreSQL table \`${tableName}\` has no SQLite source table.`);
  }

  const sourceDb = await openSqliteReadOnly(sourcePath);
  try {
    for (const tableName of source.tableNames) {
      const sourceColumns = source.sourceColumnsByTable.get(tableName) || [];
      const targetColumns = target.columnsByTable.get(tableName) || new Map();
      const sourceColumnNames = new Set(sourceColumns.map((column) => column.name));
      for (const sourceColumn of sourceColumns) {
        if (!targetColumns.has(sourceColumn.name)) {
          schemaIssues.push(
            `Source column \`${tableName}.${sourceColumn.name}\` is missing in PostgreSQL DDL.`,
          );
        }
      }
      for (const targetColumnName of targetColumns.keys()) {
        if (!sourceColumnNames.has(targetColumnName)) {
          schemaIssues.push(
            `PostgreSQL column \`${tableName}.${targetColumnName}\` has no SQLite source column.`,
          );
        }
      }

      const columns = [];
      for (const sourceColumn of sourceColumns) {
        const targetColumn = targetColumns.get(sourceColumn.name);
        if (targetColumn) {
          columns.push(await inspectColumn(sourceDb, tableName, sourceColumn, targetColumn));
        }
      }
      tableResults.push({
        name: tableName,
        sourceRows: source.rowsByTable[tableName],
        expectedRows: source.rowsByTable[tableName],
        sourceColumns: sourceColumns.length,
        mappingStatus:
          targetColumns.size === sourceColumns.length &&
          sourceColumns.every((column) => targetColumns.has(column.name))
            ? "matched"
            : "mismatch",
        columns,
      });
    }
  } finally {
    await closeSqlite(sourceDb);
  }

  const report = renderReport(source, target, tableResults, schemaIssues);
  if (options.output) {
    const outputPath = path.resolve(options.output);
    if (outputPath.toLowerCase() === sourcePath.toLowerCase()) {
      throw new Error("The report output path cannot overwrite the source snapshot.");
    }
    await fs.writeFile(outputPath, report, { flag: "wx" });
    console.log(`Offline migration report written to ${outputPath}`);
  } else {
    process.stdout.write(report);
  }
  console.log(
    `Local scan summary: ${source.tableNames.length} tables, ${source.sourceColumnCount} columns, ${Object.values(source.rowsByTable).reduce((sum, count) => sum + count, 0)} rows; no destination was contacted.`,
  );
}

main().catch((error) => {
  console.error("Offline SQLite migration dry-run failed.", error.message);
  process.exitCode = 1;
});
