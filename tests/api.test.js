// Run: node tests/api.test.js
const assert = require("node:assert");
const { createApi } = require("../js/api.js");

const api = createApi();
const run = (action) => {
  const request = api.send(action);
  api.arrive(request);
  return request.result;
};

assert.equal(run("anonymous"), "refused");
assert.equal(api.queries(), 0, "a refused request never reaches the database");
const first = api.send("load");
assert.equal(api.queries(), 0, "nothing is counted before it arrives");
assert.equal(api.send("load").result, "loaded", "the cache is empty until the first load arrives");
api.arrive(first);
assert.equal(run("load"), "cached");
assert.equal(api.queries(), 1);
assert.equal(run("anonymous"), "refused", "also when the page is cached");
assert.equal(run("save"), "saved");
assert.equal(run("load"), "loaded", "saving clears the cache");
assert.equal(run("load"), "cached");
assert.equal(api.queries(), 3);
console.log("api: all checks passed");
