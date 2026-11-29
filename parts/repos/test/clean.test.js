'use strict';
// GitHub's HTML, cleaned before a repo's tab draws it (note 106, "The PR page": PR text is not trusted). Anyone can
// write a PR or a comment, so what comes back is made only of allowed tags and attributes, and all text is escaped.
const assert = require('assert');
const { cleanHtml: c } = require('../src/clean.js');

// the brief's cases
assert.strictEqual(c('<p>hi <script>alert(1)</script>there</p>'), '<p>hi there</p>');
assert.strictEqual(c('<img src="https://evil.example/x.png" onerror="alert(1)">'), '');
assert.strictEqual(c('<img src="https://private-user-images.githubusercontent.com/1/a.png?jwt=x" alt="shot" onerror="x">'),
  '<img src="https://private-user-images.githubusercontent.com/1/a.png?jwt=x" alt="shot">');
for (const href of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', '&#106;avascript:alert(1)', ' javascript:x',
  'data:text/html,x', 'vbscript:x', 'http://github.com', '/acme/widgets', '#top'])
  assert.strictEqual(c(`<a href="${href}">x</a>`), '<a>x</a>', href);
assert.strictEqual(c('<a href="https://github.com/mina" class="user-mention" onclick="x">@mina</a>'),
  '<a href="https://github.com/mina">@mina</a>');
assert.strictEqual(c('<svg><script>alert(1)</script></svg>ok'), 'ok');
assert.strictEqual(c('<math><mi>x</mi></math>ok'), 'ok');
assert.strictEqual(c('<p style="background:url(x)">a</p>'), '<p>a</p>');
assert.strictEqual(c('<img srcset="https://evil.example/x.png 2x" alt="a">'), '');
assert.strictEqual(c('<!-- <img src=x onerror=alert(1)> -->ok'), 'ok');
assert.strictEqual(c('<b>open'), '<b>open</b>');
assert.strictEqual(c('a</div>b'), 'ab');
assert.strictEqual(c('<p title="&quot;><script>x</script>">t</p>'), '<p>t</p>');
assert.strictEqual(c('5 &lt; 6 &amp; "q"'), '5 &lt; 6 &amp; &quot;q&quot;');
assert.strictEqual(c('<li><input type="checkbox" checked disabled> done</li>'), '<li>☑ done</li>');
assert.strictEqual(c('<g-emoji alias="tada">🎉</g-emoji>'), '🎉');
assert.strictEqual(c('<div class="highlight"><pre><span class="pl-k">const</span></pre></div>'),
  '<div><pre><span>const</span></pre></div>');
assert.strictEqual(c('<ol start="3"><li>x</li></ol>'), '<ol start="3"><li>x</li></ol>');

// schemes in other spellings, and addresses GitHub's own hosts do not serve
for (const href of ['&#x6A;avascript:x', 'java&#9;script:x', 'java\nscript:x', '&#0;javascript:x', 'https', 'ftp://github.com'])
  assert.strictEqual(c(`<a href="${href}">x</a>`), '<a>x</a>', href);
assert.strictEqual(c('<a href="HTTPS://github.com/acme">x</a>'), '<a href="https://github.com/acme">x</a>');
assert.strictEqual(c('<a href="https://github.com/?a=1&amp;b=2">x</a>'), '<a href="https://github.com/?a=1&amp;b=2">x</a>');
for (const src of ['http://github.com/a.png', 'https://github.com.evil.example/a.png', 'https://evilgithubusercontent.com/a.png',
  'https://githubusercontent.com/a.png', 'https://github.com:8443/a.png', 'https://lee@github.com/a.png', 'data:image/png;base64,AAAA',
  '//github.com/a.png', 'javascript:alert(1)'])
  assert.strictEqual(c(`<img src="${src}" alt="a">`), '', src);
assert.strictEqual(c('<img src="https://github.com/acme/widgets/raw/main/a.png">'), '<img src="https://github.com/acme/widgets/raw/main/a.png">');
assert.strictEqual(c('<IMG SRC="https://user-images.githubusercontent.com/1/b.png" ALT="b">'),
  '<img src="https://user-images.githubusercontent.com/1/b.png" alt="b">');

// quotes, and what sits inside them
assert.strictEqual(c('<a href=https://github.com/acme title=x>u</a>'), '<a href="https://github.com/acme">u</a>');
assert.strictEqual(c('<a href="https://github.com/?q=a>b" onclick=\'x">\'>u</a>'), '<a href="https://github.com/?q=a%3Eb">u</a>');
assert.strictEqual(c('<img alt=\'a"b<c\' src="https://github.com/a.png">'), '<img src="https://github.com/a.png" alt="a&quot;b&lt;c">');
assert.strictEqual(c('<a href="https://github.com/a" href="javascript:x">u</a>'), '<a href="https://github.com/a">u</a>', 'the first of two wins');
assert.strictEqual(c('<a href="javascript:x" href="https://github.com/a">u</a>'), '<a>u</a>', 'the first of two wins');

// tags whose content goes with them, in any case, with what looks like a way out inside
assert.strictEqual(c('<SCRIPT>alert(1)</SCRIPT>ok'), 'ok');
assert.strictEqual(c('<script>a</p><b>b</b></script>c'), 'c');
assert.strictEqual(c('<script/>alert(1)</script>ok'), 'ok');
assert.strictEqual(c('<style>p{color:red}</style>ok'), 'ok');
assert.strictEqual(c('<textarea><img src=x onerror=alert(1)></textarea>ok'), 'ok');
assert.strictEqual(c('<iframe src="https://evil.example">x</iframe>ok'), 'ok');
assert.strictEqual(c('<template><img src=x onerror=alert(1)></template>ok'), 'ok');
assert.strictEqual(c('<select><option>x</option></select>ok'), 'ok');
assert.strictEqual(c('<object data="x">fallback</object>ok'), 'ok');
assert.strictEqual(c('<embed src="x">ok'), 'ok');
assert.strictEqual(c('<noscript><p>x</p></noscript>ok'), 'ok');
assert.strictEqual(c('<svg><svg></svg>x</svg>ok'), 'ok', 'a nested one closes only its own');
assert.strictEqual(c('<svg/>ok'), 'ok');
assert.strictEqual(c('<script>alert(1)'), '', 'never closed: the rest goes');
assert.strictEqual(c('<svg><a href="https://github.com">x</a>'), '');

// comments, doctypes and broken markup
assert.strictEqual(c('<!DOCTYPE html><p>a</p>'), '<p>a</p>');
assert.strictEqual(c('a<!-- never closed <script>x</script>'), 'a');
assert.strictEqual(c('<![CDATA[<script>x</script>]]>ok'), 'x]]&gt;ok');
assert.strictEqual(c('<?php echo 1 ?>ok'), 'ok');
assert.strictEqual(c('a < b and c<3'), 'a &lt; b and c&lt;3');
assert.strictEqual(c('<p>x<img src="https://github.com/a.png"'), '<p>x</p>', 'a tag never closed goes');
assert.strictEqual(c('<b><i>x</b>y</i>'), '<b><i>x</i></b>y');
assert.strictEqual(c('</p></b>x'), 'x');
assert.strictEqual(c('<br/><hr><br>'), '<br><hr><br>');
assert.strictEqual(c('<p/>x'), '<p>x</p>');
assert.strictEqual(c('<base href="https://evil.example/"><meta http-equiv="refresh" content="0;url=https://evil.example"><link rel=stylesheet href=x>ok'), 'ok');
assert.strictEqual(c('<form action="https://evil.example"><button formaction="x">go</button></form>'), 'go');
assert.strictEqual(c('<details open ontoggle="alert(1)"><summary>s</summary>d</details>'), '<details><summary>s</summary>d</details>');

// attributes kept only as said
assert.strictEqual(c('<ol start="x"><li>a</li></ol>'), '<ol><li>a</li></ol>');
assert.strictEqual(c('<ol start="-2" type="a"><li>a</li></ol>'), '<ol start="-2"><li>a</li></ol>');
assert.strictEqual(c('<table><tr><th align="center">h</th><td align="RIGHT">d</td><td align="justify" style="x">e</td></tr></table>'),
  '<table><tr><th align="center">h</th><td align="right">d</td><td>e</td></tr></table>');
assert.strictEqual(c('<span id="x" class="y" data-a="b" aria-label="z">s</span>'), '<span>s</span>');
assert.strictEqual(c('<li><input type="checkbox"> todo</li>'), '<li>☐ todo</li>');
assert.strictEqual(c('<li><INPUT TYPE="CHECKBOX" CHECKED> done</li>'), '<li>☑ done</li>');
assert.strictEqual(c('<input type="text" value="x">ok'), 'ok');

// text
assert.strictEqual(c('&foo; &#x1F389; &#0; &#xD800; &#99999999999; &nbsp;\'x\''), '&amp;foo; 🎉 \ufffd \ufffd \ufffd \u00a0&#39;x&#39;');
assert.strictEqual(c('&lt;script&gt;alert(1)&lt;/script&gt;'), '&lt;script&gt;alert(1)&lt;/script&gt;');
assert.strictEqual(c(''), '');
assert.strictEqual(c(undefined), '');
assert.strictEqual(c(42), '');

// a long, hostile input is read in one pass
for (const big of ['<a href="'.repeat(20000), '<div>'.repeat(20000), '<!--'.repeat(20000), '<svg>'.repeat(20000),
  '<script>'.repeat(20000), '&#'.repeat(20000) + '1'.repeat(20000), '<a '.repeat(20000), '</'.repeat(20000),
  '<i>'.repeat(20000) + '</b>'.repeat(20000), '<b>' + '<i>'.repeat(20000) + '</b>'.repeat(20000)]) {
  const t0 = Date.now();
  c(big);
  assert.ok(Date.now() - t0 < 3000, `linear, not stuck: ${big.slice(0, 12)}`);
}

console.log('CLEAN OK');
