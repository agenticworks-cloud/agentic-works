'use strict';
// The user's ask rules (`permissions.ask` in Claude Code's settings, such as `Bash(git push:*)`) that a question about a
// command says nothing of (src/askRules.js, note 710, "An ask rule on a part of a command"): which commands a rule may
// catch a part of, what Claude Code is asked for its rules, and that no switch answers then. The commands are those that
// seven versions of Claude Code, 2.1.112 to 2.1.358, asked about under such a rule, or didn't. For a variable's values,
// which those don't follow, it goes by what bash may run: any value that stands in the command, also one from elsewhere.
// a run that stops before it prints 'ASK RULES OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
process.env.HOME = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'perch-ask-rules-'));
const assert = require('assert');
const { askRules, ruleThatMayCatch } = require('../src/askRules');
const { ClaudeAgent } = require('../src/claudeAgent');

const same = assert.deepStrictEqual;
const HOME = require('os').homedir();
const PUSH = ['Bash(git push:*)'], MAIN = ['Bash(git push origin main:*)'];
/** Claude Code as it lists its rules, each a behavior and a rule, with what else is said of it. */
const lists = (...rules) => async () => ({ state: { rules: rules.map(([behavior, rule, more]) => ({ behavior, source: 'userSettings', rule, editability: 'persistent', ...more })) } });
/** Whether `rules` (the first of them) may catch a part of `commands`, each a command or a command and what it shows. */
function catches(rules, may, commands) {
  for (const [command, why] of commands.map((c) => [].concat(c))) {
    assert.strictEqual(ruleThatMayCatch(rules, command), may ? rules[0] : undefined, `${JSON.stringify(rules)}, ${JSON.stringify(command)}${why ? `: ${why}` : ''}`);
  }
}

// ---- a part of the command is what the rule names
catches(PUSH, true, ['npm test && git push', 'git push 2>&1 | tail -3', 'touch a; git push origin main', 'touch a || git push', 'touch a\ngit push', 'touch a&&git push&', 'git add . && git commit -m x && git push',
  'if touch a; then git push; fi', 'until git push; do touch a; done', 'touch a && >x git push>y', 'touch a && ! git push', 'touch a && git push # done', '(git push)', 'echo $(git push)', 'git push',
  'touch a && FOO=1 git push', 'touch a && env -u X FOO=1 git push', 'touch a && sudo -u x git push', 'touch a && timeout -k 5 5 git push', 'touch a && echo x | xargs -n 1 git push']);
catches(PUSH, false, ['touch a && touch b', 'npm test && npm run build', ['touch a && git status', 'one of its words'], ['git status && docker push x', 'both, not together'], ['touch a && git stash push', 'nor here'], ['touch a && push git', 'nor in that order'],
  ['touch a && git pushes', 'a longer word'], ['touch a && legit push', 'the same, at its start'], ['touch a && g it push', 'two words of one'], ['touch a && git pussh', 'a letter twice'], '']);
// its words end where a shell ends a word, and start where one starts, or after a folder: any other mark is of the word
for (const end of [' ', ';', '&', '|', ')', '<', '>', '`']) catches(PUSH, true, [`touch a; git push${end}x`]);
for (const start of [' ', ';', '&', '|', '(', ')', '`', '/']) catches(PUSH, true, [`touch a; x${start}git push`]);
for (const mark of ',.:=@+%~^#!?*[]{}é_-') catches(PUSH, false, [`touch a; git push${mark}x`, `touch a; git push${mark}`, `touch a; x${mark}git push`, `touch a; ${mark}git push`]);
catches(PUSH, false, ['touch a; git push/x', 'touch a; git push(x)', 'touch a; >git push', 'touch a; <git push']);
catches(['Bash(git:*)'], false, [['cd /git/x && ls .git a.git', 'a folder of that name']]);
// as a shell reads it: quotes and backslashes gone, a line that goes on in the next, blanks of any kind and number, a program by its path
catches(PUSH, true, ['touch a && "git" push', "touch a && git 'push'", "touch a && 'git push'", 'touch a && g\\it p\\ush', 'touch a && git "" push', 'touch a && git   push', 'touch a && git\tpush', 'touch a \\\n  && git \\\n  push',
  "touch a && $'git' push", 'touch a && git $"push"', "touch a && git $'pu'$'sh'", 'touch a && g\\\nit pu\\\nsh', 'touch a\\\\\ngit push', ['# in C:\\\ngit push', "a comment's line never goes on"], ['touch a\r\ngit push\r\n', 'lines that end as on Windows'], 'touch a && /usr/bin/git push', 'touch a && ~/bin/git push']);
catches(PUSH, false, ['touch a && git $push', 'touch a && git$ push', 'touch a; git push$', 'touch a; x$git push', 'touch a; $git push']);
// a program may have an .exe that the rule hasn't, in any case; one in the rule counts as its other letters do
catches(PUSH, true, ['touch a && git.exe push', 'touch a && git.EXE push', 'touch a && /c/Git/cmd/git.exe push']);
catches(PUSH, false, ['touch a && git.executor push', 'touch a && git-exe push', 'touch a && gitexe push', 'touch a && gite push']);
catches(['Bash(curl:*)'], true, ['touch a && curl.exe x', 'touch a && curl.exe']);
catches(['Bash(curl:*)'], false, ['touch a && curl.exec x', 'touch a && curl.exe.x']);
catches(['Bash(sudo git push:*)'], true, ['touch a && sudo.exe git push', 'touch a && sudo git.exe push']);
catches(['Bash(git.exe push:*)'], true, ['touch a && git.exe push']);
catches(['Bash(git.exe push:*)'], false, ['touch a && git push', 'touch a && git.EXE push']);
catches(['Bash(*.exe *)'], true, ['touch a && git.exe push', 'touch a && /x/foo.exe x']);
catches(['Bash(*.exe *)'], false, ['touch a && git push', 'touch a && touch b']);
// a backslash that parts the folders of a Windows path, which quotes or a second one keep
catches(PUSH, true, ['touch a && "C:\\Program Files\\Git\\cmd\\git.exe" push', "touch a && 'C:\\Git\\git.exe' push", 'touch a && C:\\\\Git\\\\git.exe push', 'touch a && "C:\\\\Git\\\\git.exe" push', 'G="C:\\Program Files\\Git\\cmd\\git.exe"; touch a; "$G" push']);
catches(PUSH, false, ['touch a && "C:\\Git\\git.exe" status', 'touch a && "C:\\Git\\legit.exe" push']);
// ---- a variable that the command sets is filled in; one that it doesn't stays unknown, or is empty
catches(MAIN, true, ['touch a && git push origin main', 'B=main; touch a && git push origin $B', 'export B=main && touch a && git push origin "$B"', "B='main'\ntouch a\ngit push origin $B", "B=$'main'; touch a; git push origin $B", 'B=ma\\\nin; touch a; git push origin $B', 'R=origin; B=main; touch a; git push $R $B',
  ['A=main; B=$A; touch a; git push origin $B', 'one set from another'], ['A=ma; b_2=in; touch a; git push origin $A$b_2', 'two in one word'], ['B=main;touch a;git push origin $B', 'no blanks'], ['B=main&&touch a&&git push origin $B', 'nor here'], ['_=main; touch a; git push origin $_', 'its name']]);
catches(MAIN, false, ['touch a && git push origin $B', 'B=dev; touch a; git push origin $B', ['B=main; touch a; git push origin $Bx', 'another variable'], ['B=main; touch a; git push origin $xB', 'the same'],
  ['1B=main; touch a; git push origin $B', 'no name of one'], ['B=main; touch a; git push origin B', 'no variable'], ['B=$(echo main); touch a; git push origin $B', 'what a $( ) gives is not known']]);
catches(MAIN, true, ['if touch a; then F=--no-verify; fi; git push $F origin main', 'touch a; git push origin $F main', 'touch a; git ${F} push "$F" origin main', 'touch a; git push origin ma${F}in', 'F=x; touch a; git push origin main$F']);
catches(['Bash(rm -rf /)'], true, ['touch a; rm -rf /$D', 'touch a; rm -rf "/$D"']);
for (const empty of ['', '""', "''"]) catches(MAIN, true, [[`X=${empty}; B=main; touch a; git push "origin" $B 'x'`, 'after an empty one']]);
// it may have any value that the command gives it, wherever it does: a setting may be for one case, one round of a loop or one command alone, or stand in a function that runs later, and what looks like one may be none
for (const other of ['B=dev', 'B=dev ./x', 'B+=x ./x', './x B=dev', './x --B=dev', 'echo "B=dev"', '# B=dev', "cat > e <<'EOF'\nB=dev\nEOF"]) catches(MAIN, true, [`B=main\n${other}\ngit push origin $B`, `${other}\nB=main\ngit push origin $B`, `git push origin $B\n${other}\nB=main`]);
catches(MAIN, true, ['if touch a; then B=dev; else B=main; fi; git push origin $B', 'if touch a; then B=main; else B=dev; fi; git push origin $B', 'B=main; touch a; B=dev git push origin $B', 'B=dev; git push origin $B; B=main; git push origin $B', ['p() { git push origin $B; }; B=main; p', 'a function above it'], ['for i in 1 2; do git push origin $B; B=main; done', 'the next round'],
  ['A=x; A=main; A=dev; B=$A; touch a; git push origin $B', 'one set from another'], ['B=$A; A=main; touch a; git push origin $B', 'before that is set'], ['B=main; touch a; A=$B; B=$A; git push origin $B', 'and back'], ['# B=main\ngit push origin $B', 'a comment, for nothing']]);
for (const r of ['up', 'origin']) for (const b of ['dev', 'x', 'main']) for (const f of ['-q', '-f']) catches([`Bash(git push ${r} ${b} ${f}:*)`], true, [['for r in up origin; do for b in dev x main; do F=-q; touch a && F=-f; git push $r $b $F; done; done', "each beside each of the others'"]]);
for (const end of ' \t\n;&|()<>`') catches(['Bash(./x y z)'], false, [[`B=main${end}y; touch a; ./x $B z`, 'where a value ends']]);
for (const mark of ',:.{}[]@#%~!*^?_+-=/é') catches([`Bash(./x a${mark}b y)`], true, [[`B=a${mark}b; touch a; ./x $B y`, 'and where it goes on']]);
catches(['Bash(./x y z)'], false, [['B={x y}; touch a; ./x $B z', 'here too: a brace with no $ keeps nothing together'], ['{ B=${C}; y; }; ./x $B z', 'nor does one that ended'], ['case $E in p) L=($(ls) b); y;; q) ./x ${L[0]} z;; esac', 'where a list with ( ) in it ends']]);
for (const quote of ['"', "'"]) catches(MAIN, false, [[`B=${quote}${quote}; main; git push origin $B ${quote}x${quote}`, 'where an empty one does']]);
catches(MAIN, false, [['B=ma; B=in; touch a; git push origin $B', 'one value or another, not both']]);
// nothing that stands before a setting or a loop hides it: a quote that ends right behind a name and a `=`, a # in quotes, a quote with no other
for (const text of ['./deploy "--env=$E"; ', 'gh api "repos/o/r/pulls?state=open"; ', 'grep -q "^TOKEN=" .env || echo "TOKEN=x"; ', "sed -i 's/A=1/A=2/' .env; ", 'git commit -m "Fix #12"; ', "sed -i 's/color: #fff/color: #000/' a.css; ", 'python3 - <<\'EOF\'\nprint(f"n={n}")\nEOF\n', "cat > f <<'EOF'\nB=don't\nEOF\n", 'git commit -m "Look for changes in the user\'s folder"; ', 'echo "B="; echo "$B"; ']) {
  catches(MAIN, true, [`${text}B=main; git push origin "$B" 'x'`, `${text}for b in dev main; do git push origin "$b" 'x'; done`]);
}
// a loop's variable may be any of the loop's words
catches(MAIN, true, ['for b in main; do git push origin $b; done', 'for b in main dev; do git push origin $b; done', 'for b in dev main x; do touch a; git push origin "$b"; done', 'for b in dev main\ndo git push origin $b\ndone', 'for \tb \tin\tdev \tmain ; do git push origin $b; done', 'for b in dev \\\n  main; do git push origin $b; done', 'for b in dev ma\\\nin; do git push origin $b; done', "for b in 'dev' \"main\"; do git push origin $b; done",
  ['for b in dev main; do touch a; done; git push origin $b', 'after it too'], ['for b in dev main; do B=$b; git push origin $B; done', 'handed on'], ['B=main; for b in dev $B; do git push origin $b; done', 'a variable among them'], ['b=main; for b in dev; do touch a; done; git push origin $b', 'or what it was before'], ['for b in $(git tag | head) main; do git push origin $b; done', 'behind what is not known'], ['for b in "a;b" main; do git push origin $b; done', 'behind a ; in quotes'], ['for b in a\\;b main; do git push origin $b; done', 'or a kept one'], ['for b in $(git fetch; git tag) main; do git push origin $b; done', 'or one in a $( )'], ['for b in $(git fetch\ngit tag) main; do git push origin $b; done', 'or a new line in it'], ['for b in $(git tag $(date) 2>&1) v#1 main; do git push origin $b; done', 'or another $( ) in it'], ['for x in $(for b in dev main; do git push origin $b; done); do touch $x; done', "within another loop's words"]]);
catches(MAIN, false, ['for b in dev main; do git push up $b; done', 'for b in dev x; do git push origin $b; done', ['for b in dev main; do git push origin $c; done', 'another variable'], ['for b in dev; do main; git push origin $b; done', 'where its words end'], ['for b in dev\ndo main; git push origin $b; done', 'or here'], ['for b in\ndo main; git push origin $b; done', 'it has none'], ['E=; for b in $E; do touch a; done; git push origin $b', 'none'], ['for b into main; git push origin $b', 'no loop'], ['for b main; git push origin $b', 'nor this'], ['xfor b in main; git push origin $b', 'nor this one']]);
// any stretch of a value will do, from a word's start to a word's end, as it may be a list: quoted or not, from a variable, in braces, as a default
const ONE = ['Bash(./x b y)'];
catches(ONE, true, ['for i in a b; do ./x $i y; done', 'L="a b"; for i in $L; do ./x $i y; done', 'L="a b"; touch a && L=c; for i in $L d; do ./x $i y; done', 'for i in {a,b}; do ./x $i y; done', 'for i in {b,a}; do ./x $i y; done', 'for i in ${L:-a b}; do ./x $i y; done', ...[':-', '-', ':=', '=', ':+', '+'].map((sign) => `L="\${LIST${sign}b a}"; for i in $L; do ./x $i y; done`), 'L=(a b); for i in "${L[@]}"; do ./x $i y; done', 'L=(b a); ./x "${L[0]}" y', "L=(a 'b' ); ./x ${L[1]} y", 'L=(a); L+=(b); ./x ${L[1]} y', 'L="a "; L+="b"; for i in $L; do ./x $i y; done',
  ['LIST=(b a); ./x "${LIST[0]}" y', 'a longer name'], [': ${L=a b}; for i in $L; do ./x $i y; done', 'a default that sets it'], ['L=("a)" b); ./x "${L[1]}" y', 'behind a ) in quotes'], ['L=($(ls a) b); ./x "${L[1]}" y', 'or in a $( )'], ['L=($(ls\ndate) b); ./x "${L[1]}" y', 'of two lines, too'], ['L=($(echo $(date) b)); ./x "${L[6]}" y', 'or behind another one there'], ['L=($(f() { echo b; }; f)); ./x "${L[0]}" y', 'or a function'], ['L=(\n  a # x; y (1 min)\n  b\n); ./x "${L[1]}" y', 'or in a comment'], ['L=(\n  a # 1 (x\n  b\n); ./x "${L[1]}" y', 'or a ( alone there'], ['L=( $(M=(b); ./x ${M[0]} y) )', 'within another list'], ['declare -A L=([one]=a [two]=b); ./x "${L[two]}" y', 'by its key'], ['L=a; L+=" c b"; for i in $L; do ./x $i y; done', 'added to it'], ['L=${M:-a\n}b; for i in $L; do ./x $i y; done', 'behind a default of two lines']]);
for (const mark of ' \t\n;&|()<>`{},:=') catches(ONE, true, [[`IFS='${mark}'; L="a${mark}b"; for i in $L; do ./x $i y; done`, 'whatever parts its words'], [`IFS='${mark}'; L="a${mark}b${mark}c"; for i in $L; do ./x $i y; done`, 'one between two']]);
for (const mark of './-_@%+é#!?*~^[]') catches(ONE, false, [[`L="a${mark}b"; ./x $L y`, 'what parts no words'], [`L="b${mark}a"; ./x $L y`, 'nor here']]);
catches(ONE, false, ['for i in a c; do ./x $i y; done', ['L=(a) b; ./x "${L[1]}" y', 'where a list ends'], ['A=z; L=b$A-c; ./x $L y', 'a variable in it ends no word'], ['A=z; L=c-${A}b; ./x $L y', 'nor does it start one']]);
// a word of it may be made from another variable, or have marks in it that part words elsewhere
catches(ONE, true, ['R=b; L="${R}a ${R}"; for i in $L; do ./x $i y; done', 'R=b; for i in ${R}a ${R}; do ./x $i y; done', 'R=b; L=(${R}a "${R}"); ./x "${L[1]}" y', ['for p in a:1 b:2; do ./x ${p%%:*} y; done', 'the first of two'], ['for p in 1=a 2=b; do ./x "${p#*=}" y; done', 'or the second']]);
for (const word of ['${R}/b', '$R/b', 'a,b', 'a{b', 'a:b', '--e=b', 'a;b']) catches([`Bash(./x ${word.replace(/\$\{?R\}?/, '/srv')} y)`], true, [`R=/srv; L="\${R}/a ${word}"; for i in $L; do ./x $i y; done`, `R=/srv; L="${word} c"; for i in $L; do ./x $i y; done`]);
catches(['Bash(./x a b y)'], true, [['L="x 1\na b"; IFS="\n"; for i in $L; do ./x $i y; done', 'its lines']]);
for (const list of ['"a b" "c d"', "'a b' 'c d'", '"a b"\t"c d"', 'a\\ b c\\ d', 'a" b" c" d"']) catches(['Bash(./x c d y)'], true, [`for i in ${list}; do ./x $i y; done`, `L=(${list}); ./x "\${L[1]}" y`]);
for (const whole of ['L="a b"', 'L=(a b)', 'L=(a\n  b)', 'L=(a); L+=(b)', 'L=a; L+=" b"', 'L="a (x) b"; L="a b"']) catches(['Bash(./x a b y)'], true, [`${whole}; ./x "\${L[@]}" y`]);
for (const c of ['"git fetch" "git push"', "'git fetch' 'git push'", '"git push"']) catches(PUSH, true, [[`for c in ${c}; do $c; done`, 'words of two']]);
// in braces it is the same. A default is one of its values, wherever it stands. One that is changed as it's used counts as it was
catches(MAIN, true, ['B=main; touch a; git push origin ${B}', 'B=main; touch a; git push origin "${B}"', 'B=ma; touch a; git push origin ${B}in', 'for b in dev main; do git push origin ${b}; done', ...[':-', '-', ':=', '=', ':+', '+'].flatMap((sign) => [`touch a; git push origin \${B${sign}main}`, `B=dev; touch a; git push origin \${B${sign}main}`]),
  ...[':-dev', '-dev', ':=dev', '=dev', ':?', '?', ':?not set', '?a {b} c', '%x', '#x', '/x/y', ':0:9', '^', '[0]', '[@]'].map((other) => `B=main; touch a; git push origin \${B${other}}`), ...[':+-f ', '+-f '].map((other) => [`F=1; touch a; git push \${F${other}}origin main`, 'nothing']),
  ['C=main; touch a; git push origin ${B:-$C}', 'a variable'], ['touch a; git push origin ${B:-${C:-main}}', 'another default'], ['touch a; git push origin ${A:-${B:-${C:-${D:-main}}}}', 'and another'], ['touch a; git push origin ${A:-${B:-x}main}', 'more behind one'], ['touch a; git push origin ${B:-"main"}', 'in quotes'], ['touch a; git push origin ${B:=${C}main}', 'behind one that is empty'], ['touch a; B=${1:-main}; git push origin $B', "a script's first word"], ['touch a; git push origin ${10:-main}', 'or its tenth'],
  ['touch a; : ${B:=main}; git push origin $B', 'set by it'], ['B=dev; touch a; : "${B=main}"; git push origin $B', 'here too'], ['git push origin $B; : ${B:=main}', 'before it'], ['C=${B:=main}; touch a; git push origin $B', 'in a value'], ['touch a; : ${A:=${BRANCH:=main}}; git push origin $BRANCH', 'in another default'],
  ['touch a; echo ${B:-main}; git push origin $B', 'one that is not set by it, for nothing'], ['R=ma; : "${B:=${R}in}"; git push origin "$B"', 'with a variable in it'], ['R=ma; B="${1:-${R}in}"; git push origin "$B"', 'here too'], ['C=origin; f() { R=${C}; }; f; git push $R main', 'a brace that ends behind it']]);
catches(MAIN, false, ['touch a; git push origin ${B}', 'touch a; git push origin ${B:-dev}', 'touch a; git push origin B:-main', ['B=main; touch a; git push origin ${B}x', 'more of the word'], ['touch a; git push origin ${B:?main}', 'what it says when there is none'], ['touch a; : ${B:?not main}; git push origin $B', 'nor is that a value'], ['touch a; : ${B:=dev} main; git push origin $B', 'where that ends'], ['B=main; touch a; git push origin ${#B}', 'its length'], ['B=main; touch a; git push origin ${!B}', "another's value"]]);
catches(PUSH, true, ['V=push; touch a; git ${V}', 'V=pu; touch a; git ${V}sh', 'touch a; git ${V:-push}', 'G=git; touch a; ${G} push', 'touch a; ${G:-git} push', ['C=${C:-git push}; touch a; $C', 'a default with a blank, in no quotes'], ['V=${W:-x pu}sh; touch a; git $V', 'and more of the value behind it']]);
// what only looks like one is read as it stands too, and hides nothing
catches(["Bash(awk '{print $1}':*)"], true, ["touch a && awk '{print $1}' f"]);
catches(["Bash(awk '{print ${x:-a b}}':*)"], true, ["touch a && awk '{print ${x:-a b}}' f"]);
catches(['Bash(echo ${x)'], true, ["touch a; echo '${x'"]);
catches(['Bash(echo ${x})'], false, ["touch a; echo '${x'"]);
catches(PUSH, true, ["echo '${B:-'; git push", "echo '${B:-' ${C:-x}; git push", "echo '${A:-${B:-'; git push",'echo }; git push', 'echo $; git push', 'echo "a$"; git push', 'echo ${}; git push']);
// one that is added to, or made from its own: from any value that it may have, as often as it takes
catches(MAIN, true, ['B=ma; B+=in; touch a; git push origin $B', 'B=m; B+=a; B+=i; B+=n; touch a; git push origin $B', "B=ma; B+='in'; touch a; git push origin $B", 'C=in; B=ma; B+=$C; touch a; git push origin $B', 'export B=ma; export B+=in; git push origin $B', 'B=ma; export "B+=in"; git push origin $B', 'BR=ma; BR+=in; touch a; git push origin $BR', ['touch a; B+=main; git push origin $B', 'to nothing'], ['touch a && B=dev; B+=main; git push origin $B', 'or that'], ['B=main; touch a && B+=x; git push origin $B', 'or not'], 'B=m; B=${B}a; B="$B"in; touch a; git push origin $B']);
catches(MAIN, false, [['B=ma; B+=in; touch a; git push origin ${B}g', 'more of the word'], ['B=main; B=x$B; B+=y; touch a; git push origin ${B}z', 'all of them more']]);
for (const e of ['dev', 'dev-1', 'prod', 'prod-1']) catches([`Bash(./deploy --env=${e}:*)`], true, ['E=dev; touch a && E=prod; E="$E-1"; ./deploy --env=$E', 'E=dev; touch a && E=prod; E=${X:-$E-1}; ./deploy --env=$E']);
for (const [f, may] of [['a', true], ['b', true], ['a b', true], ['b a b a', true], ['a b '.repeat(100).trim(), true], ['c', false], [`${'a b '.repeat(100)}c`, false]]) catches([`Bash(npm test ${f})`], may, ['F=; touch a && F="$F a"; touch b && F="$F b"; npm test $F', 'F=; for i in 1 2 3 4; do F="$F a"; F="$F b"; done; npm test $F']);
for (const path of ['/srv/app/logs', '/opt/app/logs']) catches([`Bash(rm -rf ${path}:*)`], true, ['D=/srv; [ -d /x ] && D=/opt; D=$D/app; D=$D/logs; rm -rf $D']);
catches(['Bash(./x b-1-2-1)'], true, [['A=a; B=b; A=$B-1; B=$A-2; ./x $A', 'two that are made of each other']]);
catches(['Bash(./x b-2-1)', 'Bash(./x a-1-2)'], false, ['A=a; B=b; A=$B-1; B=$A-2; ./x $A']);
// `$1` and `$@` may be any stretch of the command itself, which a function may be handed, or `set --`
catches(MAIN, true, ['p() { git push origin $1; }; touch a; p main', 'p() { git push origin "$1"; }; p dev; p main', 'p() { git push origin ${1}; }; p main', 'p() { git push origin ${1:-dev}; }; p main', 'p() { git push $2 $1; }; p main origin', 'p() { git push origin $9; }; p 1 2 3 4 5 6 7 8 main', 'p() { git push origin ${12}; }; p main', 'p() { git push origin ma$1; }; p in',
  ['p() { git push origin $1n; }; p mai', 'a letter behind it'], ['p() { B=$1; git push origin $B; }; p main', 'handed on'], ['for p in "dev 1" "main 2"; do set -- $p; git push origin $1; done', 'a word of a word'], ['B=main; p() { git push origin $1; }; p $B', 'a variable'],
  'p() { git push "$@"; }; p origin main', 'p() { git push $*; }; p origin main', 'p() { git "${@}"; }; p push origin main', 'p() { git push ${*}; }; p origin main', 'p() { git push "${@:2}"; }; p x origin main', 'p() { git push origin "$@"; }; p main', ['p() { git push "$@" origin main; }; p', 'none'], ['p() { git push $* origin main; }; p', 'here too'], 'set -- dev main; git push origin "$2"', ["bash -c 'git push origin $1' _ main", "a script's"]]);
catches(['Bash(./x a b)'], true, [['p() { ./x "$1"; }; p "a b"', 'one of two words']]);
catches(PUSH, false, [["git stash | awk '{print $1}'; echo push", 'only what stands together in it']]);
catches(MAIN, false, [['p() { git push origin $1; }; p main"/x"', 'and only up to where a word ends']]);
catches(MAIN, false, ['p() { git push origin $1; }; p dev', 'p() { git push "$@"; }; p origin dev', ['p() { git push origin $0; }; p main', "the script's own name"], ['p() { git push origin $#; }; p main', 'how many they are'], ['p() { git push origin $1; }; p main/x', 'a longer one']]);
// any name of one, and no other
for (const name of ['constructor', '__proto__', '_', 'b2', 'BRANCH']) { catches(MAIN, true, [`${name}=main; touch a; git push origin $${name}`, `for ${name} in dev main; do git push origin \${${name}}; done`]); catches(MAIN, false, [`touch a; git push origin $${name}`, `touch a; git push origin \${${name}}`]); }
// $HOME is the home folder, whatever looks to set it, and what the command sets it to
catches([`Bash(rm -rf ${HOME}/x:*)`], true, ['touch a && rm -rf $HOME/x', 'touch a && rm -rf ${HOME}/x', 'touch a && rm -rf ${HOME:?}/x', 'touch a && rm -rf ${HOME:-/y}/x', 'touch a && rm -rf "$HOME/x"', 'touch a && rm -rf "$HOME"/x', 'D=$HOME/x; touch a; rm -rf $D', 'touch a; ls $HOME/x; rm -rf $HOME/x', 'touch a; HOME=/y ./z; rm -rf $HOME/x', 'make install HOME=/y; rm -rf $HOME/x', 'touch a && "C:\\Git\\rm.exe" -rf $HOME/x']);
catches([`Bash(rm -rf ${HOME}/x:*)`], false, ['touch a && rm -rf $HOME/y', 'touch a && rm -rf $home/x', 'H=x; touch a && rm -rf $H/x']);
catches([`Bash(rm -rf ${HOME}*)`], false, [['touch a && rm -rf $HOMES/x', 'another variable']]);
catches(['Bash(rm -rf /y/x:*)'], true, ['export HOME=/y; touch a; rm -rf $HOME/x']);
catches(['Bash(ls $HOME:*)'], true, [['touch a && ls $HOME', 'as the rule has it']]);
process.env.HOME = 'C:\\Users\\kim';
for (const home of ['C:\\Users\\kim', 'C:/Users/kim']) catches([`Bash(rm -rf ${home}/x:*)`], true, [['touch a; rm -rf "$HOME/x"', 'a home folder on Windows']]);
process.env.HOME = HOME;
// a value in quotes is all that stands in them, whatever other texts the command has: an arrow, or the address at the end of a commit's message
const WIP = ['Bash(gh pr create *WIP*)'];
for (const value of ['"a WIP"', "'a WIP'", "$'a WIP'", '"5\\" WIP"', '"a (b\\) WIP"', '"a \'b\' WIP"', "'a \"b\" WIP'", 'a" "\'WIP\'', 'a\\(b\\)WIP', 'a\\ WIP', '"a\nWIP"', "'a\nWIP'", '"5\\" a \\\nWIP"', 'a\\\nWIP']) catches(WIP, true, [`T=${value}; touch a; gh pr create -t "$T"`]);
for (const text of ['echo "->"', "echo 'a ->'", 'echo "1 <"', 'git commit -m "b\n\nCo-Authored-By: A <a@example.com>"']) catches(WIP, true, [`T="a WIP"; ${text}; gh pr create -t "$T"`, `T='a WIP'; ${text}; gh pr create -t "$T"`]);
catches(WIP, true, ['N=b; T="a $N WIP"; touch a; gh pr create -t "$T"']);
catches(WIP, false, [['T="a"; N="WIP"; touch a; gh pr create -t "$T"', 'no more than stands in them'], ['T=a\nWIP; touch a; gh pr create -t "$T"', 'nor what the next line has']]);
// so is one in quotes that start before its name
catches(WIP, true, ['export "T=a WIP"; touch a; gh pr create -t "$T"', "export\t'T=a WIP'; touch a; gh pr create -t \"$T\"", 'export "N=b" "T_1=a WIP"; touch a; gh pr create -t "$T_1"', 'export "T"="a WIP"; touch a; gh pr create -t "$T"', 'export "T=say \\"a=b\\" WIP"; touch a; gh pr create -t "$T"', 'T=a; export "T+= WIP"; touch a; gh pr create -t "$T"', 'export N=b \\\n"T=a WIP"; touch a; gh pr create -t "$T"']);
catches(WIP, false, [['"T=a WIP"; touch a; gh pr create -t "$T"', 'a program of that name'], ['export "T\'=a WIP"; touch a; gh pr create -t "$T"', 'no name']]);
// one in an option's value, or in a setting's, is filled in there too
catches(['Bash(./deploy --env=prod:*)'], true, ['E=prod; touch a; ./deploy --env=$E', 'E=prod; touch a; ./deploy --env="$E" x', 'E=prod; touch a; ./deploy "--env=$E"', 'E=pr; F=od; touch a; ./deploy --env=$E$F', 'E=--e; O="$E"nv=prod; touch a; ./deploy $O']);
catches(['Bash(./deploy --env=prod:*)'], false, ['E=dev; touch a; ./deploy --env=$E', 'E=prod; touch a; env=$E ./deploy --env=dev']);
catches(['Bash(TO=main ./deploy:*)'], true, ['B=main; touch a; TO=$B ./deploy']);
// a value is read whole. A command may come to 1,000,000 characters, its values' among them each time they are read, and its values may stand in each other 100 deep; with more, any rule may be in it
catches(['Bash(./deploy *prod)'], true, [[`A=pro; B=d; C=${'x'.repeat(5000)}$A$B; touch a; ./deploy $C`, 'a long value']]);
const words = (n) => Array.from({ length: n }, (_, i) => `w${n + i}`).join(' '), chain = (n) => `V0=x; ${Array.from({ length: n }, (_, i) => `V${i + 1}=$V${i}; `).join('')}touch $V${n}`, doubled = (n) => chain(n).replace(/=(\$\w+)/g, '=$1$1');
const X = 'x'.repeat(999_998), LISTS = 'B='.repeat(1000);   // of the second, each `B=` has the rest of it for a value: 999,000 characters in all
catches(PUSH, false, [[X, 'with a blank before it and one behind it'], ...[' ', '\t', '\n'].map((blank) => [blank.repeat(1_000_000), 'blanks count as one']), [`B=${'x'.repeat(490_000)}; touch $B $B`, 'a value is read once for both'], [`${LISTS} C=${'x'.repeat(1000)}`, 'values of 1,000,000 in all'], [chain(99), '100 deep'], [doubled(60), 'a value of 2^60 characters, each half read once']]);
catches(PUSH, true, [[`${X}x`, 'one more'], [`B=${'x'.repeat(500_000)}; touch $B`, 'a value counts too'], [`B=git; echo $B ${'x'.repeat(600_000)}`, 'and what is read again, behind a value that led further'], [`${LISTS} C=${'x'.repeat(1001)}`, 'here one more'], [chain(100), 'one deeper'], [`B=${'x'.repeat(20_000_000)}; touch $B`, 'far more']]);
for (const none of [[], ['WebFetch']]) catches(none, false, [[`${X}x`, 'and no rule for commands'], [`${X}xxx`, 'nor for a longer one']]);
// nor one that takes more than 1,000,000 places to look from: each character that is new takes all that the rule may be at, ten here behind the nine `a`s
const NEW = (from, n) => Array.from({ length: n }, (_, i) => String.fromCodePoint(from + i)).join(''), placesTo = (n) => `${NEW(0x4e00, n)} aaaaaaaaa${NEW(0x20000, 99_985)}`, STARS = [`Bash(${'a*'.repeat(9)}b)`];
catches(STARS, false, [[placesTo(5), '1,000,000 places']]); catches(STARS, true, [[placesTo(6), 'and one more'], [`B=\${B}a; touch $B ${NEW(0x20000, 20_000)}`, 'those of all its rounds together']]);
// what `$1`, `$2` … may be is read once for them all: a script that uses each behind many beginnings of a rule's words is read
const ARGUMENTS = [...'123456789@*'].flatMap((n) => ['g', 'git ', 'git p', 'git push ', 'git push o', 'git push origin ', 'git push origin m'].map((start) => `${start}$${n}`)).join('; ');
catches(MAIN, false, [[`${ARGUMENTS} ${'x'.repeat(2000)}`, 'every argument, seven times each']]);
// a long one is no slow one, whatever stands in it: a file in base64, say, is one long word. The time is this process's own, as others may hold it up
const TEN = [...'0123456789'].map((c) => c.repeat(30));
for (const [what, may, command, rules = PUSH] of [['ten rules, with a variable of many values behind each beginning of their words', true, `${'B=;'.repeat(50_000)} ${TEN.flatMap((c) => [...c].map((_, i) => `${c.slice(i)}$B`)).join(' ')}`, TEN.map((c) => `Bash(${c}x:*)`)],
  ['a rule of one letter, which may have begun at any of them', true, `S=/; ${Array.from({ length: 10_000 }, (_, i) => i.toString(2)).join('').replace(/./g, (bit) => (bit === '1' ? 'a"$S"' : 'a'))}`, [`Bash(${'a'.repeat(300)}:*)`]],
  ['a word', false, `echo ${'x'.repeat(100_000)} | base64 -d > f`], ['words', false, `for b in ${words(100_000)}; do touch a; done`], ['words that are used', true, `for b in ${words(100_000)}; do touch $b; done`], ['loops in loops', false, `${[...'abcd'].map((v) => `for ${v} in ${words(1000)}; do `).join('')}touch $a $b $c $d`], ['a long value used often', false, `B=${'x'.repeat(50_000)}; B=y; echo ${'$B'.repeat(25_000)}`], ['a value of many ${', false, `B=${'${'.repeat(150_000)}`], ['a list of many (', false, `B=(${'('.repeat(300_000)}`],
  ...['"', "'", '$', '{', '${B:-{}', '$B', 'B+=x;', 'for b in x;', 'for ', '\\', '\\\n', '#', ' "B', '\n'].map((part) => [`many ${JSON.stringify(part)}`, false, `B=x; echo ${part.repeat(100_000 / part.length)}`]), ...['${B:-', 'B=', 'B+=', '${B:=', 'for b in '].map((part) => [`many ${JSON.stringify(part)}`, true, `B=x; echo ${part.repeat(100_000 / part.length)}`])]) {
  const from = process.cpuUsage(); catches(rules, may, [[command, what]]);
  const { user, system } = process.cpuUsage(from); assert(user + system < 2_000_000, `${what} took ${(user + system) / 1000} ms`);
}

// ---- a rule with stars: its pieces in their order. Where one has a blank before it, so has the command; where one has a blank behind it, a word ends there
catches(['Bash(git pu*)'], true, ['touch a && git push', 'touch a && git pull', 'touch a && git push-fake']);
catches(['Bash(git pu*)'], false, ['touch a && git status', 'touch a && legit pull']);
catches(['Bash(npm*publish)'], true, ['touch a && npm publish', 'touch a && npm run x:publish', 'touch a && npmx unpublish']);
catches(['Bash(npm*publish)'], false, ['touch a && npm run publisher', 'touch a && xnpm publish', 'publish && npm test']);
catches(['Bash(git * --force)'], true, ['touch a && git push --force', 'touch a && git push origin main --force', ['touch a && git --force', 'nothing for the star']]);
catches(['Bash(git * --force)'], false, ['touch a && git push --force-with-lease', 'touch a && git push', 'x --force && git push', 'touch a && git push x--force']);
catches(['Bash(git * main)'], true, ['touch a && git push origin main']);
catches(['Bash(git * main)'], false, [['touch a && git diff origin/main', 'only a program has its folder before it'], ['touch a && git push;main', 'nor has it a blank here']]);
catches(['Bash(*prod*)'], true, ['touch a && ./x --env=prod-2', 'touch a && ./reproduce']);
catches(['Bash(*prod*)'], false, ['touch a && ./x --env=dev']);
catches(['Bash(make *)'], true, ['touch a && make', 'touch a && make x']);
catches(['Bash(make *)'], false, ['touch a && remake x', 'touch a && make-x']);
catches(['Bash(*/* push)'], true, ['touch a && ./git push', 'touch a && /usr/bin/git -C x push']);
catches(['Bash(*/* push)'], false, ['touch a && git push', 'touch a && ./push']);
catches(['Bash(* x * x)'], true, ['touch a && cp x y x']);
catches(['Bash(* x * x)'], false, [['touch a && cp x y', 'each piece after the one before']]);
// `/**/` is any number of folders, none too
catches(['Bash(rm -rf src/**/a/**/x)'], true, ['touch a && rm -rf src/a/x', 'touch a && rm -rf src/b/a/x', 'touch a && rm -rf src/a/b/x', 'touch a && rm -rf src/b/c/a/d/e/x']);
catches(['Bash(rm -rf src/**/a/**/x)'], false, ['touch a && rm -rf src/x', 'touch a && rm -rf srca/x', 'touch a && rm -rf src/ax']);
catches(['Bash(rm -rf src/**/**/x)'], true, ['touch a && rm -rf src/x']);
catches(['Bash(rm -rf src/***/x)', 'Bash(rm -rf src/*/x)'], false, ['touch a && rm -rf src/x']);
// `:*` at a rule's end is "whatever follows"; before that, its colon counts as any character does
catches(['Bash(npm run test:* --ci)'], true, ['touch a && npm run test:unit --ci']);
catches(['Bash(npm run test:* --ci)'], false, ['touch a && npm run test --ci', 'touch a && npm run test:unit']);
catches(['Bash(npm run test:*\nx)'], false, [['npm run test\nx', "nor is a line's end the rule's"]]);
// one with neither, and one with characters that mean something in a pattern, with several blanks, with quotes, with an emoji, or of two lines
catches(['Bash(npm run deploy)'], true, ['touch a && npm run deploy', 'npm run deploy 2>&1 | tail -3']);
catches(['Bash(npm  run deploy)'], true, ['touch a && npm  run deploy']);
catches(['Bash( npm run deploy )'], true, ['touch a&&npm run deploy']);
catches(["Bash(git commit -m $'a b':*)"], true, ["touch a && git commit -m $'a b'"]);
catches(['Bash(./d.sh (x) [y]:*)'], true, ['touch a && ./d.sh "(x)" "[y]" z']);
catches(['Bash(./d.sh:*)'], false, ['touch a && ./dxsh']);
catches(['Bash(git commit -m "a (b)":*)'], true, ['touch a && git commit -m "a (b)"']);
catches(['Bash(git commit -m 🚀 x:*)'], true, ['touch a && git commit -m "🚀 x"']);
catches(['Bash(git commit *a\nb*)'], true, [['touch a && git commit -m "a\nb"', 'of two lines']]);

// ---- which rules: any of them, the first that may, as it is written; the whole tool's catches every command; another tool's none, nor one that is no rule
same(['touch a && git push', 'touch a && rm x', 'git push && rm x'].map((command) => ruleThatMayCatch(['Bash(rm:*)', ...PUSH], command)), [PUSH[0], 'Bash(rm:*)', 'Bash(rm:*)']);
for (const whole of ['Bash', 'Bash(*)']) catches([whole], true, ['touch a && touch b', '']);
catches(['Edit(./git push/**)', 'WebFetch', 'mcp__bash__git push', 'BashOutput', 'Monitor(git push:*)', 'Bash(git push', 'XBash(git push:*)', 'Bash (git push:*)', 'bash(git push:*)'], false, ['touch a && git push']);
catches([], false, ['touch a && git push']);
// a question that names no command, which the switches answer as any other: only the whole tool's rule catches it
for (const none of [undefined, null, 5]) { catches(PUSH, false, [[none, 'no command']]); catches(['Bash'], true, [[none, 'the whole tool']]); }

(async () => {
  await whatItAsks();
  await noSwitchAnswers();

  process.exitCode = 0;
  console.log('ASK RULES OK');
})().catch((e) => { console.error(e); process.exit(1); });

/** What Claude Code is asked for its rules, and what is made of its answer. */
async function whatItAsks() {
  same(await askRules({ listPermissionRules: lists(['allow', 'Bash(*)'], ['ask', 'Bash(git push:*)'], ['deny', 'Bash(rm:*)'], ['ask', 'WebFetch']) }), ['Bash(git push:*)', 'WebFetch'], 'its ask rules');
  same(await askRules({ listPermissionRules: lists(['ask', 'Bash(a)', { notInEffect: true }], ['ask', 'Bash(b)']) }), ['Bash(b)'], "one that an organization's settings leave out of effect is no rule");
  same(await askRules({ listPermissionRules: lists(['allow', 'Bash(*)']) }), [], 'none');
  // an older one (2.1.119, 2.1.112) has no such list, but says its settings
  const refuses = async () => { throw new Error('Unsupported control request subtype: list_permission_rules'); };
  const has = (permissions) => async () => ({ effective: { permissions }, sources: [] });
  same(await askRules({ listPermissionRules: refuses, getSettings: has({ allow: ['Bash(*)'], ask: PUSH }) }), PUSH, 'the ask rules in its settings');
  same(await askRules({ getSettings: has({ ask: PUSH }) }), PUSH, 'with an SDK that has no such call');
  for (const permissions of [{ allow: ['Bash(*)'] }, undefined]) same(await askRules({ listPermissionRules: refuses, getSettings: has(permissions) }), [], 'none in its settings');
  same(await askRules({ listPermissionRules: lists(['ask', 'Bash(a)']), getSettings: has({ ask: ['Bash(b)'] }) }), ['Bash(a)'], 'the list, where there is one');
  // one that says neither, or not in time: not known
  for (const q of [null, {}, { listPermissionRules: refuses }, { listPermissionRules: refuses, getSettings: refuses }, { listPermissionRules: async () => ({}), getSettings: async () => ({}) }]) same(await askRules(q), null);
  const never = () => new Promise(() => {}), real = { setTimeout, clearTimeout }, set = [], cleared = [];
  global.setTimeout = (f, ms, ...rest) => { const t = real.setTimeout(f, ms === 2000 ? 5 : ms, ...rest); set.push([t, ms]); return t; };
  global.clearTimeout = (t) => { cleared.push(t); real.clearTimeout(t); };
  try {
    same(await askRules({ listPermissionRules: never }), null, 'it never answers');
    same(await askRules({ listPermissionRules: refuses, getSettings: never }, 7), null, 'nor to the second');
    same(set.map(([, ms]) => ms), [2000, 7], 'waited for: 2 s, both askings together');
    same(await askRules({ listPermissionRules: lists() }), []);
    same(cleared, set.map(([t]) => t), 'and nothing goes on waiting');
  } finally { Object.assign(global, real); }
  // one that answered in time is heard, when this window was held up meanwhile and comes to both its answer and the end of the wait late
  await new Promise(setImmediate);
  const heldUp = askRules({ listPermissionRules: () => new Promise((r) => { setImmediate(r, { state: { rules: [{ behavior: 'ask', rule: 'Bash(a)' }] } }); }) }, 5);
  for (const till = Date.now() + 20; Date.now() < till;) { /* what holds it up */ }
  same(await heldUp, ['Bash(a)'], 'an answer that came in time');
}

/** The switches say yes to a command, and a rule may catch a part of it: the card all the same, which says so (ClaudeAgent._ask). */
async function noSwitchAnswers() {
  /** A tab's agent whose switches say `by`, and whose Claude Code has these ask rules: what it does at a question, in order, a "no" of its own last. */
  const tab = (rules, { by = { from: '/git', rows: ['shell'] }, listPermissionRules } = {}) => {
    const log = [], a = { emit: (e) => log.push(e.kind, ...(e.reason ? [e.reason] : [])), _stop: async () => {},
      query: { listPermissionRules: listPermissionRules || (() => { log.push('rules?'); return lists(...rules.map((r) => ['ask', r]))(); }) },
      opts: { autoAllow: () => by, askPermission: async () => { log.push('card'); return { decision: 'allow' }; } } };
    return async (tool, input, o = { decisionReasonType: 'subcommandResults' }) => {
      log.length = 0; const { behavior, ...answer } = await ClaudeAgent.prototype._ask.call(a, tool, input, o);
      if (behavior === 'allow') same(answer, { updatedInput: input }); else log.push(behavior, answer);
      return [...log];
    };
  };
  const push = { command: 'npm test && git push' }, build = { command: 'npm test && npm run build' };
  const CAUGHT = ['permission', 'The ask rule Bash(git push:*) may be about a part of this command, so the Permissions switches leave it to you.', 'card'];
  const rules = ['WebFetch', ...PUSH], ask = tab(rules);
  for (const tool of ['Bash', 'Monitor']) {
    same(await ask(tool, push), ['rules?', ...CAUGHT], `${tool}: a rule may catch it`);
    same(await ask(tool, build), ['rules?', 'allowed'], `${tool}: none does`);
  }
  rules.pop();
  same(await ask('Bash', push), ['rules?', 'allowed'], 'its rules are asked for at each question: this one is gone');
  // asked for only where one may be hidden, and a switch would answer
  for (const [tool, input] of [['Edit', { file_path: '/git/w/a.js' }], ['mcp__ssh__run', push]]) same(await ask(tool, input), ['allowed'], tool);
  same(await tab(PUSH, { by: null })('Bash', push), ['permission', 'card'], 'the switches ask');
  same(await ask('Bash', push, { decisionReasonType: 'rule' }), ['permission', 'card'], 'Claude Code says that a rule did it');
  // not known: the card
  same(await tab(PUSH, { listPermissionRules: async () => { throw new Error('no'); } })('Bash', build),
    ['permission', "Claude Code didn't say what its ask rules are, so the Permissions switches leave this command to you.", 'card']);
  // the turn is stopped, or its process let go, while they are asked for: no switch says yes to what no longer runs, and no card asks about it
  for (const command of [push, build]) {
    for (const when of ['while', 'before', 'never']) {
      const stop = new AbortController(); if (when === 'before') stop.abort();
      const slow = tab(PUSH, { listPermissionRules: async () => { if (when === 'while') stop.abort(); return lists(['ask', PUSH[0]])(); } });
      same(await slow('Bash', command, { signal: stop.signal }), when !== 'never' ? ['deny', { message: 'The turn was stopped.' }] : command === push ? CAUGHT : ['allowed'], `stopped ${when}`);
    }
  }
}
