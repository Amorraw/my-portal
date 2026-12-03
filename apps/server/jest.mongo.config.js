// The same tests against MongoDB (the hosted web version's database) instead of SQLite.
// Jest workers inherit this environment variable; see src/__tests__/helpers/testDb.ts.
// Each test file starts its own throwaway mongod. With many at once a busy machine
// starts some too slowly, so this run uses fewer workers and longer time limits.
process.env.TEST_DB = "mongo";
module.exports = { ...require("./jest.config.js"), testTimeout: 60000, maxWorkers: 2 };
