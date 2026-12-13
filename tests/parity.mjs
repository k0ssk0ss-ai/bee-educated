// Runs the browser importer / validator / audit in Node for tests/test_parity.py.
// stdin: {"replies": [{"name", "text"}], "packages": [{"test", "key"}]} → stdout: the same lists, results.
import { importReply } from '../js/importer.js';
import { validate } from '../js/validate.js';
import { audit } from '../js/audit.js';

let input = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) input += chunk;
const { replies = [], packages = [] } = JSON.parse(input);
const out = {
  replies: replies.map(({ name, text }) => {
    const r = importReply(text, name);
    return { ok: r.ok, errors: r.errors, warnings: r.warnings, tasks: r.tasks, test: r.test, key: r.key };
  }),
  packages: packages.map(({ test, key }) => {
    const v = validate(structuredClone(test), key);
    return { errors: v.errors, tasks: v.tasks.size, audit: audit(test, key) };
  }),
};
process.stdout.write(JSON.stringify(out));
