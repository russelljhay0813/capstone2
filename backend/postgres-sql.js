import { readFileSync } from "node:fs";

const schemaPath = new URL("../database/postgres/schema.sql", import.meta.url);
const schemaSql = readFileSync(schemaPath, "utf8");
const postgresIdentifiers = new Map(
  [...schemaSql.matchAll(/"([^"]+)"/g)].map(([, name]) => [name.toLowerCase(), name]),
);

function isIdentifierStart(character) {
  return /[A-Za-z_]/.test(character);
}

function isIdentifierPart(character) {
  return /[A-Za-z0-9_$]/.test(character);
}

function consumeQuoted(sql, start, quote) {
  let index = start + 1;
  while (index < sql.length) {
    if (sql[index] === quote) {
      if (sql[index + 1] === quote) {
        index += 2;
        continue;
      }
      return index + 1;
    }
    index += 1;
  }
  return sql.length;
}

function quoteIdentifier(identifier) {
  const canonical = postgresIdentifiers.get(identifier.toLowerCase());
  if (canonical) return `"${canonical}"`;
  if (/[A-Z]/.test(identifier) && /[a-z]/.test(identifier)) {
    return `"${identifier.replaceAll('"', '""')}"`;
  }
  return identifier;
}

export function preparePostgresSql(sql) {
  if (typeof sql !== "string") throw new TypeError("SQL query must be a string.");

  let output = "";
  let placeholder = 0;
  let index = 0;

  while (index < sql.length) {
    const character = sql[index];

    if (character === "'" || character === '"') {
      const end = consumeQuoted(sql, index, character);
      output += sql.slice(index, end);
      index = end;
      continue;
    }

    if (character === "-" && sql[index + 1] === "-") {
      const end = sql.indexOf("\n", index);
      output += sql.slice(index, end < 0 ? sql.length : end);
      index = end < 0 ? sql.length : end;
      continue;
    }

    if (character === "/" && sql[index + 1] === "*") {
      let depth = 1;
      let end = index + 2;
      while (end < sql.length && depth > 0) {
        if (sql[end] === "/" && sql[end + 1] === "*") {
          depth += 1;
          end += 2;
        } else if (sql[end] === "*" && sql[end + 1] === "/") {
          depth -= 1;
          end += 2;
        } else {
          end += 1;
        }
      }
      output += sql.slice(index, end);
      index = end;
      continue;
    }

    if (character === "$") {
      const delimiter = sql.slice(index).match(/^\$[A-Za-z_][A-Za-z0-9_]*\$|^\$\$/)?.[0];
      if (delimiter) {
        const close = sql.indexOf(delimiter, index + delimiter.length);
        const end = close < 0 ? sql.length : close + delimiter.length;
        output += sql.slice(index, end);
        index = end;
        continue;
      }
    }

    if (character === "?") {
      placeholder += 1;
      output += `$${placeholder}`;
      index += 1;
      continue;
    }

    if (isIdentifierStart(character)) {
      let end = index + 1;
      while (end < sql.length && isIdentifierPart(sql[end])) end += 1;
      output += quoteIdentifier(sql.slice(index, end));
      index = end;
      continue;
    }

    output += character;
    index += 1;
  }

  return output;
}
