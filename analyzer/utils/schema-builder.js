function makeCacheData(logicName) {
  return {
    version: '1',
    generatedAt: new Date().toISOString(),
    logicName,
    tables: {},
    visual: {},
    checklist: [],
  };
}

function addTable(cache, tableName) {
  if (!cache.tables[tableName]) {
    cache.tables[tableName] = { columns: [], foreignKeys: [] };
    cache.visual[tableName] = { x: 0, y: 0, width: 200 };
  }
  return cache.tables[tableName];
}

function addColumn(table, name, type, keys = []) {
  table.columns.push({ name, type, keys });
}

function addForeignKey(table, column, refTable, refColumn, attributes = {}) {
  table.foreignKeys.push({ column, refTable, refColumn, attributes });
}

function addChecklistItem(cache, item) {
  cache.checklist.push(item);
}

module.exports = { makeCacheData, addTable, addColumn, addForeignKey, addChecklistItem };
