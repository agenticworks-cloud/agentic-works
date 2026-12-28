'use strict';
// A meeting's invitation (note 313, "A meeting without a chat"): who is invited, and its words with the links in them.
// Made-up people and addresses.
const test = require('node:test'); const assert = require('node:assert');
const { readInvitation } = require('../src/invitation');

const person = (name, address, response, type = 'required') => ({ type, status: { response }, emailAddress: { name, address } });
/** The invitation read from an event with this body and these attendees, and what Graph was asked. */
async function read(content, attendees = [], id = 'AAMk/1=') {
  const asked = [];
  const g = { get: async (path, o) => { asked.push([path, o]); return { body: { contentType: 'text', content }, attendees, organizer: { emailAddress: { name: 'Kim Lee', address: 'Kim@example.com' } } }; } };
  return Object.assign(await readInvitation(g, id), { asked });
}
const words = async (content) => (await read(content)).words;

test("asks for the meeting's own body, as text, and its people", async () => {
  assert.deepStrictEqual((await read('Hello')).asked, [['/me/events/AAMk%2F1%3D?$select=body,attendees,organizer', { text: true }]]);
});

test('who is invited: names with their answers, without the rooms and the organizer', async () => {
  const { invited } = await read('', [
    person('Kim Lee', 'KIM@example.com', 'none'),
    person('Ana Silva', 'ana@example.com', 'none'), person('Ben Doe', 'ben@example.com', 'accepted'), person('Dana Fox', 'dana@example.com', 'declined'),
    person('Bo Example', 'bo@example.com', 'tentativelyAccepted', 'optional'), person('Ann Sample', 'ann@example.com', 'notResponded'),
    person('', 'guest@example.org', 'none'), person('Room 4B', 'room4b@example.com', 'accepted', 'resource'),
  ]);
  assert.strictEqual(invited, 'Ana Silva, Ben Doe (accepted), Dana Fox (declined), Bo Example (tentative), Ann Sample, guest@example.org');
  assert.strictEqual((await read('', [])).invited, '', 'no one else');
  assert.strictEqual((await readInvitation({ get: async () => ({ attendees: [person('Ana Silva', '', 'none')] }) }, 'x')).invited, 'Ana Silva', 'no organizer and no address said: nobody is taken for the organizer');
});

test('more than twenty people: the first twenty, and how many more', async () => {
  const many = (n) => Array.from({ length: n }, (_, i) => person(`P${i + 1}`, `p${i + 1}@example.com`, 'none'));
  assert.ok((await read('', many(20))).invited.endsWith('P19, P20'));
  assert.ok((await read('', many(23))).invited.endsWith('P19, P20 and 3 more'));
});

test('the words as written, their blank lines and rules cut down', async () => {
  assert.deepStrictEqual(await words('Hello all,\r\n\r\n\r\n\r\nAgenda:  \r\n  *   the plan\r\n________________________________________\r\nBring <notes>, 3 < 4\r\n[cid:image001.png@01DB]\r\n\r\n'),
    ['Hello all,\n\nAgenda:\n  *   the plan\n\nBring <notes>, 3 < 4']);
  assert.deepStrictEqual([await words(''), await words(' \r\n\r\n '), await words(undefined)], [[], [], []]);
  assert.deepStrictEqual((await readInvitation({ get: async () => null }, 'x')), { invited: '', words: [] }, 'an answer with nothing in it');
});

test('a link on some words says where it goes; a mail or phone link is only its words', async () => {
  assert.deepStrictEqual(await words('View map<https://www.example.com/map?q=1> or call\nAna Silva<mailto:ana@example.com>, +1 555 0100<tel:+15550100>'),
    ['View map (', { text: 'example.com', url: 'https://www.example.com/map?q=1', to: 'https://www.example.com/map?q=1' }, ') or call\nAna Silva, +1 555 0100']);
  assert.deepStrictEqual(await words('<http://example.org/a>\nYes'), ['(', { text: 'example.org', url: 'http://example.org/a', to: 'http://example.org/a' }, ')\nYes'], 'on a line of its own');
});

test("a link that goes through Microsoft's check says the place behind it, and still goes through", async () => {
  const wrapped = 'https://nam12.safelinks.protection.outlook.com/?url=https%3A%2F%2Fdocs.example.com%2Fplan%3Fa%3D1&data=05&reserved=0';
  assert.deepStrictEqual(await words(`The plan<${wrapped}>`), ['The plan (', { text: 'docs.example.com', url: wrapped, to: 'https://docs.example.com/plan?a=1' }, ')']);
  assert.deepStrictEqual(await words(wrapped), [{ text: 'docs.example.com/plan?a=1', url: wrapped, to: 'https://docs.example.com/plan?a=1' }], 'written out');
  const not = 'https://nam12.safelinks.protection.outlook.com/?url=javascript%3Aalert(1)';
  assert.deepStrictEqual((await words(`Odd<${not}>`))[1], { text: 'nam12.safelinks.protection.outlook.com', url: not, to: not }, 'only a web address is believed');
  const fake = 'https://safelinks.protection.outlook.com.example.org/?url=https%3A%2F%2Fdocs.example.com';
  assert.strictEqual((await words(`Odd<${fake}>`))[1].text, 'safelinks.protection.outlook.com.example.org', "only Microsoft's own");
});

test('an address written out is a link, without the punctuation after it, and cut when long', async () => {
  const link = (text, url) => ({ text, url, to: url });
  assert.deepStrictEqual(await words('See https://example.com/agenda. (Or http://example.org/x?)'),
    ['See ', link('example.com/agenda', 'https://example.com/agenda'), '. (Or ', link('example.org/x', 'http://example.org/x'), '?)']);
  const long = 'https://teams.example.com/l/meetup-join/' + 'a'.repeat(200);
  const [cut] = await words(long);
  assert.deepStrictEqual([cut.url, cut.text], [long, long.slice(8, 68) + '…']);
  // its own address behind it: one link, not two; another's: both are said
  assert.deepStrictEqual(await words('Join: https://meet.example.com/1<https://meet.example.com/1?p=2>'), ['Join: ', { text: 'meet.example.com/1', url: 'https://meet.example.com/1?p=2', to: 'https://meet.example.com/1?p=2' }]);
  assert.deepStrictEqual(await words('https://bank.example<https://example.org/x>'), ['https://bank.example (', link('example.org', 'https://example.org/x'), ')'], 'words that name another place');
  assert.deepStrictEqual([await words('https://'), await words('(https://)')], [['https://'], ['(https://)']], 'no address at all');
  assert.deepStrictEqual(await words('Odd<https://exa mple.com/a>'), ['Odd (', link('exa mple.com/a', 'https://exa mple.com/a'), ')'], 'one that names no place: as written');
});
