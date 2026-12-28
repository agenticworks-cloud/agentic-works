'use strict';
// A fake company renew command (src/renewCommand.js, note 140) for the tests: argv[2] says what it does. It reads the
// sign-in on stdin, except where it says otherwise.
//   print <text> [code]: prints argv[3] and exits with argv[4], or 0; echo: prints what it was given, as `got`, in a
//   whole sign-in, with its folder and ACME_URL, and whether an argument or a variable holds a token; say: a token on
//   stderr, then exit 1; signal: ends itself; killed <text>: prints argv[3], then ends itself; stay <text> <folder>:
//   prints argv[3], writes its process number into the folder and doesn't end; hang <folder>: starts a program of its
//   own, and neither ends: each writes its process number into the folder; deaf <folder>: the same, and neither ends
//   when asked to (SIGTERM); leave <folder>: leaves such a program behind, then prints a whole sign-in; unread: closes
//   its stdin at once, then prints a whole sign-in; big <bytes>: prints a whole sign-in padded to that size.
// What doesn't end does after a minute all the same, so that a test run that is stopped leaves nothing running.
const fs = require('node:fs');
const path = require('node:path');

const [mode, arg, code] = process.argv.slice(2);
const WHOLE = { access_token: 'access-2', refresh_token: 'long-2', expires_at: 2000000000 };
const print = (text, exit = 0) => process.stdout.write(text, () => process.exit(exit));
// written beside and renamed, so that whoever waits for the file never reads it empty
const note = (file) => { fs.writeFileSync(`${file}.tmp`, String(process.pid)); fs.renameSync(`${file}.tmp`, file); };
const stay = () => setTimeout(() => process.exit(), 60e3);
const ignoreTerm = () => process.on('SIGTERM', () => {});
const start = (role, folder, stdio) => require('node:child_process').spawn(process.execPath, [__filename, role, folder], { stdio });

const read = (then) => {
  let got = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (t) => { got += t; });
  process.stdin.on('end', () => then(got));
};

if (mode === 'print') read(() => print(arg, Number(code || 0)));
if (mode === 'echo') {
  read((got) => {
    const held = [...process.argv, ...Object.values(process.env)].some((v) => v.includes('access-1') || v.includes('long-1'));
    print(JSON.stringify({ ...WHOLE, got, held, folder: process.cwd(), url: process.env.ACME_URL, kept_by: { app: 'Acme Works', id: 'i1' } }));
  });
}
if (mode === 'say') read(() => { process.stderr.write('refused long-1\n', () => process.exit(1)); });
if (mode === 'signal') read(() => process.kill(process.pid, 'SIGKILL'));
if (mode === 'killed') read(() => process.stdout.write(arg, () => process.kill(process.pid, 'SIGKILL')));
if (mode === 'stay') read(() => process.stdout.write(arg, () => { note(path.join(code, 'command.pid')); stay(); }));
if (mode === 'hang') { note(path.join(arg, 'command.pid')); start('child', arg, 'inherit'); stay(); }
if (mode === 'deaf') { ignoreTerm(); note(path.join(arg, 'command.pid')); start('deafChild', arg, 'inherit'); stay(); }
if (mode === 'child') { note(path.join(arg, 'child.pid')); stay(); }
if (mode === 'deafChild') { ignoreTerm(); note(path.join(arg, 'child.pid')); stay(); }
if (mode === 'leave') {
  // none of this command's pipes, so that its answer doesn't wait for the program it leaves
  start('deafChild', arg, 'ignore').unref();
  const then = () => (fs.existsSync(path.join(arg, 'child.pid')) ? print(JSON.stringify(WHOLE)) : setTimeout(then, 10));
  stay();   // the limit of its wait, should the file never come
  read(then);
}
if (mode === 'unread') { fs.closeSync(0); print(JSON.stringify(WHOLE)); }
if (mode === 'big') print(JSON.stringify({ ...WHOLE, pad: 'x'.repeat(Number(arg)) }));
