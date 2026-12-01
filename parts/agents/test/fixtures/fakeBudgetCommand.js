'use strict';
// A fake company budget helper for the tests: argv[2] says what it does. ok: progress on stderr, prints argv[3], exits 0;
// signin: exits 2; fail: argv[3] (or a default) as the last stderr line, exits 1; quiet: exits 3 with no stderr; sleep:
// never ends; empty: exits 0 printing nothing; big: prints 1 MiB; env: prints a budget whose note is the environment
// variable named argv[3] (or 'unset'); count: appends a line to the file argv[3], then prints argv[4].
const [mode, a, b] = process.argv.slice(2);
if (mode === 'ok') { process.stderr.write('reading the budget\n'); process.stdout.write(`${a}\n`); process.exit(0); }
if (mode === 'signin') process.exit(2);
if (mode === 'fail') { process.stderr.write('opening the gateway\n' + (a || "the gateway can't be reached (on the VPN?).") + '\n'); process.exit(1); }
if (mode === 'quiet') process.exit(3);
if (mode === 'sleep') setInterval(() => {}, 1000);
if (mode === 'empty') process.exit(0);
if (mode === 'big') process.stdout.write('x'.repeat(1024 * 1024));
if (mode === 'env') { process.stdout.write(JSON.stringify({ limit: 600, used: 1, note: process.env[a] || 'unset' }) + '\n'); process.exit(0); }
if (mode === 'count') { require('fs').appendFileSync(a, 'run\n'); process.stdout.write(`${b}\n`); process.exit(0); }
