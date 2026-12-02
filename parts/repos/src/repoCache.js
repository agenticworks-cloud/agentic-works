'use strict';
// Each account's full repo list, kept in a file in Gannet's storage folder once fetched, so opening All repos (and
// finding the owners in it) never waits on GitHub again until ⟳. Beside it, the last account list and each account's
// recently pushed repos and organizations, so a start draws the owners at once and fetches them after. A file that
// cannot be read counts as none.
const fs = require('fs');
const path = require('path');

function createRepoCache(dir) {
  const fileOf = (login) => path.join(dir, `repos-${encodeURIComponent(login)}.json`);
  const ownersFile = (login) => path.join(dir, `owners-${encodeURIComponent(login)}.json`);
  const accountsFile = path.join(dir, 'accounts.json');
  const read = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return undefined; } };
  // written whole to a temp file and renamed, so a reader never sees half a file
  const write = (file, data) => {
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ fetchedAt: new Date().toISOString(), ...data }));
    fs.renameSync(tmp, file);
  };
  return {
    get(login) {
      const data = read(fileOf(login));
      return data && Array.isArray(data.repos) ? { repos: data.repos, fetchedAt: String(data.fetchedAt || '') } : undefined;
    },
    set(login, repos) { write(fileOf(login), { repos }); },
    forget(login) { fs.rmSync(fileOf(login), { force: true }); },
    /** The accounts as the last read listed them: { accounts: [{ login, source }], fetchedAt }, or undefined. */
    getAccounts() {
      const data = read(accountsFile);
      return data && Array.isArray(data.accounts) ? { accounts: data.accounts, fetchedAt: String(data.fetchedAt || '') } : undefined;
    },
    setAccounts(accounts) { write(accountsFile, { accounts: accounts.map(({ login, source }) => ({ login, source })) }); },
    /** An account's recently pushed repos and organizations as last fetched: { pushed, orgs, fetchedAt }, or undefined. */
    getOwners(login) {
      const data = read(ownersFile(login));
      return data && Array.isArray(data.pushed) && Array.isArray(data.orgs) ? { pushed: data.pushed, orgs: data.orgs, fetchedAt: String(data.fetchedAt || '') } : undefined;
    },
    setOwners(login, { pushed, orgs }) { write(ownersFile(login), { pushed, orgs }); },
  };
}

module.exports = { createRepoCache };
