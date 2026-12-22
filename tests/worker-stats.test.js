// /api/stats : une panne passagère de la base ne doit ni être gardée 6 h ni
// effacer les derniers totaux connus (worker/journal.js, fausse base D1).
import assert from "node:assert/strict";
import { statsDonnes } from "../worker/journal.js";

let writes = 0;
const db = (cached) => ({
  exec: async () => {},
  prepare: (sql) => ({
    first: async () => cached,
    all: async () => { throw new Error("D1 en panne"); },
    bind() { return this; },
    run: async () => { writes++; },
    sql,
  }),
});
const now = Date.now();
const vieux = await statsDonnes({ JOURNAL_DB: db({ at: 0, data: '{"donnes":777}' }) }, now);
assert.equal((await vieux.json()).donnes, 777);
assert.equal(vieux.headers.get("cache-control"), "no-store");
assert.equal((await (await statsDonnes({ JOURNAL_DB: db(null) }, now)).json()).donnes, 0);
assert.equal(writes, 0);
console.log("worker-stats.test.js : OK");
