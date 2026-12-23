'use strict';
// What one part offers another inside Agentic Works (docs/notes/320-email.design.md, "Services"): a part offers a value
// by name, another part uses it by name. Parts start in folder order, so a use can come before the offer; it sees a
// value offered later, and sees it go when the offer is disposed or the offering part stops. The registry is handed to
// each part on its own context only, never on VS Code's, so no other extension can reach a value.

class Services {
  constructor({ log }) {
    this.log = log;
    this.offers = new Map();     // name -> { partId, value }
    this.uses = new Set();       // every live use: { partId, name, listeners, dead }
  }

  // The offer/use pair one part gets as `context.services`.
  forPart(id) {
    return {
      offer: (name, value) => this.offer(id, name, value),
      use: (name) => this.use(id, name),
    };
  }

  offer(partId, name, value) {
    const held = this.offers.get(name);
    if (held) throw new Error(`Agentic Works: service ${name} is already offered by ${held.partId}`);
    const entry = { partId, value };
    this.offers.set(name, entry);
    this.tell(name, value);
    return {
      dispose: () => {
        if (this.offers.get(name) !== entry) return;   // already taken back, by this or by withdraw
        this.offers.delete(name);
        this.tell(name, undefined);
      },
    };
  }

  use(partId, name) {
    const services = this;
    const use = {
      partId,
      name,
      listeners: new Set(),
      dead: false,
      get value() {
        const held = use.dead ? undefined : services.offers.get(name);
        return held ? held.value : undefined;
      },
      onDidChange(fn) {
        if (use.dead) return { dispose() {} };
        use.listeners.add(fn);
        return { dispose: () => { use.listeners.delete(fn); } };
      },
      dispose() {
        use.dead = true;
        use.listeners.clear();
        services.uses.delete(use);
      },
    };
    this.uses.add(use);
    return use;
  }

  // Takes back what the part offered, then ends the part's own uses: they hear nothing more.
  withdraw(partId) {
    for (const [name, entry] of [...this.offers]) {
      if (entry.partId !== partId) continue;
      this.offers.delete(name);
      this.tell(name, undefined);
    }
    for (const use of [...this.uses]) if (use.partId === partId) use.dispose();
  }

  // A listener that throws is logged; the others still hear.
  tell(name, value) {
    for (const use of [...this.uses]) {
      if (use.name !== name) continue;
      for (const fn of [...use.listeners]) {
        try {
          fn(value);
        } catch (err) {
          this.log(`Agentic Works: a listener of service ${name} threw: ${err && err.message ? err.message : err}`);
        }
      }
    }
  }
}

module.exports = { Services };
