// Stand-in for backend.js in the tests: the same functions, with the "database" kept in localStorage
// (so every page in the test browser shares it, like phones sharing Firestore) and the same rules as
// firestore.rules: only confirmed emails on the band list get in; only admins change the band list.
const KEY = "sirfake", ADMINS = ["josh@sir.test"];
const empty = () => ({ accounts: {}, members: {}, contacts: {}, gigs: {}, mail: [], oldRules: false });
const load = () => { try { return { ...empty(), ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return empty(); } };
let db = load();
const bc = new BroadcastChannel("sirfake");
const listeners = new Set();
const fire = () => setTimeout(() => { for (const l of [...listeners]) l(); }, 15);
// (the whole database goes with the message: another page's copy of localStorage can lag behind)
function commit() { localStorage.setItem(KEY, JSON.stringify(db)); bc.postMessage(db); fire(); }
bc.onmessage = ev => { db = ev.data; fire(); };
const copy = o => JSON.parse(JSON.stringify(o));

export const configured = true;

/* signing in (this page's user, like a phone's own sign-in) */
let user = null, userCb = null;
const saved = sessionStorage.getItem("sirfake-user");
if (saved && db.accounts[saved]) user = { email: saved, verified: !!JSON.parse(sessionStorage.getItem("sirfake-verified") || "false") };
const tell = () => setTimeout(() => userCb?.(user ? { ...user } : null), 10);
const setUser = u => {
  user = u;
  if (u) { sessionStorage.setItem("sirfake-user", u.email); sessionStorage.setItem("sirfake-verified", JSON.stringify(u.verified)); }
  else { sessionStorage.removeItem("sirfake-user"); sessionStorage.removeItem("sirfake-verified"); }
  tell();
};
const fail = code => Object.assign(new Error(code), { code });

export function watchUser(cb) { userCb = cb; tell(); return () => { userCb = null; }; }
export async function signIn(email, password) {
  await wait(40);
  const e = email.trim().toLowerCase(), a = db.accounts[e];
  if (!e.includes("@")) throw fail("auth/invalid-email");
  if (!password) throw fail("auth/missing-password");
  if (!a || a.password !== password) throw fail("auth/invalid-credential");
  setUser({ email: e, verified: a.verified });
}
export async function signUp(email, password) {
  await wait(40);
  const e = email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw fail("auth/invalid-email");
  if (db.accounts[e]) throw fail("auth/email-already-in-use");
  if ((password || "").length < 6) throw fail("auth/weak-password");
  db.accounts[e] = { password, verified: false };
  db.mail.push({ to: e, kind: "confirm" });
  commit();
  setUser({ email: e, verified: false });
}
export async function sendCheckAgain() { db.mail.push({ to: user.email, kind: "confirm" }); commit(); }
export async function checkConfirmed() {
  await wait(40);
  user = { email: user.email, verified: !!db.accounts[user.email]?.verified };
  sessionStorage.setItem("sirfake-verified", JSON.stringify(user.verified));
  fire();
  return { ...user };
}
export async function resetPassword(email) { db.mail.push({ to: email.trim().toLowerCase(), kind: "reset" }); commit(); }
export async function signOut() { setUser(null); }
const wait = ms => new Promise(r => setTimeout(r, ms));

/* the rules */
const signedIn = () => !!user && user.verified;
const isMember = () => signedIn() && !!db.members[user.email];
const canWrite = () => isMember() && db.members[user.email]?.readOnly !== true;
const isAdmin = () => signedIn() && (ADMINS.includes(user.email) || db.members[user.email]?.admin === true);
const denied = () => fail("permission-denied");
const okContact = d => typeof d.name === "string" && d.name.length > 0 && d.name.length <= 120 && ["promoter", "venue", "band"].includes(d.type) && ["new", "contacted", "followup", "booked", "declined"].includes(d.status);
// (db.oldRules: the rules published before gigs existed, which turn the gigs collection down)
const gigsAllowed = () => isMember() && !db.oldRules;
const gigsWritable = () => canWrite() && !db.oldRules;
const okGig = d => typeof d.date === "string" && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(d.date) && ["pencilled", "confirmed", "cancelled"].includes(d.status) && Array.isArray(d.contacts) && d.contacts.length <= 50;

// (tests can make the band list never arrive, to see what the app does when it's stuck loading)
const hang = (() => { try { return !!sessionStorage.getItem("sirfake-hang"); } catch { return false; } })();
export function startFresh() { location.reload(); }
function watch(allowed, give, next, failed) {
  let live = true;
  const run = () => {
    if (!live || hang) return;
    if (!allowed()) { live = false; listeners.delete(run); failed?.(denied()); return; }
    give(next);
  };
  listeners.add(run);
  setTimeout(run, 30);
  return () => { live = false; listeners.delete(run); };
}

export function watchMembers(next, failed) {
  return watch(() => isMember() || isAdmin(), cb => cb(copy(Object.values(db.members))), next, failed);
}
export function saveMember(email, data, by) {
  return new Promise((res, rej) => setTimeout(() => {
    const id = email.trim().toLowerCase();
    if (!isAdmin() || typeof data.name !== "string" || !data.name || data.name.length > 40) return rej(denied());
    db.members[id] = { ...(db.members[id] || {}), ...data, email: id, addedBy: by };
    commit();
    res();
  }, 20));
}
export function updateMember(email, changes) {
  return new Promise((res, rej) => setTimeout(() => {
    const m = db.members[email];
    if (!m) return rej(fail("not-found"));
    const merged = { ...m, ...changes };
    if (!isAdmin() || typeof merged.name !== "string" || !merged.name || merged.name.length > 40) return rej(denied());
    db.members[email] = merged;
    commit();
    res();
  }, 20));
}
export function removeMember(email) {
  return new Promise((res, rej) => setTimeout(() => {
    if (!isAdmin() || email === user.email) return rej(denied());
    delete db.members[email];
    commit();
    res();
  }, 20));
}

let writeFailed = () => {};
export function onWriteError(fn) { writeFailed = fn; }
function write(change) {
  setTimeout(() => {
    try { change(); commit(); } catch (e) { writeFailed(e); }
  }, 10);
}
const stamp = () => ({ seconds: Math.floor(Date.now() / 1000), nanoseconds: 0 });

export function watchContacts(next, failed) {
  return watch(isMember, cb => cb(copy(Object.entries(db.contacts).map(([id, c]) => ({ ...c, id, saving: false }))), { offline: !!window.__fakeOffline, saving: false }), next, failed);
}
export function addContact(data, by) {
  const id = "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  write(() => {
    if (!canWrite() || !okContact(data)) throw denied();
    db.contacts[id] = { ...copy(data), created: stamp(), createdBy: by, updated: stamp(), updatedBy: by };
  });
  return id;
}
export function updateContact(id, changes, by) {
  write(() => {
    const c = db.contacts[id];
    if (!c) throw fail("not-found");
    const merged = { ...c, ...copy(changes), updated: stamp(), updatedBy: by };
    if (!canWrite() || !okContact(merged)) throw denied();
    db.contacts[id] = merged;
  });
}
export function logContact(id, entry, changes, by) {
  write(() => {
    const c = db.contacts[id];
    if (!c) throw fail("not-found");
    const log = [...(c.log || [])];
    if (!log.some(l => JSON.stringify(l) === JSON.stringify(entry))) log.push(copy(entry));
    const merged = { ...c, ...copy(changes), log, updated: stamp(), updatedBy: by };
    if (!canWrite() || !okContact(merged)) throw denied();
    db.contacts[id] = merged;
  });
}
export function deleteContact(id) {
  write(() => {
    if (!canWrite()) throw denied();
    delete db.contacts[id];
  });
}

// (the same as backend.js: no date yet is stored as 9999-12-31, which the rules accept)
const NO_DATE = "9999-12-31";
const fromDb = g => (g.date === NO_DATE ? { ...g, date: "" } : g);
const toDb = data => ("date" in data && !data.date ? { ...data, date: NO_DATE } : data);
export function watchGigs(next, failed) {
  return watch(gigsAllowed, cb => cb(copy(Object.entries(db.gigs).map(([id, g]) => fromDb({ ...g, id, saving: false }))), { offline: !!window.__fakeOffline, saving: false }), next, failed);
}
export function addGig(data, by) {
  const id = "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  write(() => {
    if (!gigsWritable() || !okGig(toDb(data))) throw denied();
    db.gigs[id] = { ...copy(toDb(data)), created: stamp(), createdBy: by, updated: stamp(), updatedBy: by };
  });
  return id;
}
export function updateGig(id, changes, by) {
  write(() => {
    const g = db.gigs[id];
    if (!g) throw fail("not-found");
    const merged = { ...g, ...copy(toDb(changes)), updated: stamp(), updatedBy: by };
    if (!gigsWritable() || !okGig(merged)) throw denied();
    db.gigs[id] = merged;
  });
}
export function deleteGig(id) {
  write(() => {
    if (!gigsWritable()) throw denied();
    delete db.gigs[id];
  });
}

/* for the tests */
window.__fake = {
  verify(email) { db.accounts[email].verified = true; commit(); },
  state() { return copy(db); },
  reset() { db = empty(); commit(); },
  oldRules(on) { db.oldRules = !!on; commit(); },
  me() { return user && { ...user }; }
};
