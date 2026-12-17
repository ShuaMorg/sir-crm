// SIR gig contacts: the screens. Everything to do with Firebase is in backend.js.
// (The ?v= makes phones fetch the new file after an update, not a copy they kept of the old one.)
import * as B from "./backend.js?v=6";

/* ---------- What's in a contact ---------- */

const TYPES = [
  { id: "promoter", label: "Promoter" },
  { id: "venue", label: "Venue" },
  { id: "band", label: "Band" }
];
const STATUSES = [
  { id: "new", label: "Not contacted" },
  { id: "contacted", label: "Contacted" },
  { id: "followup", label: "Follow up" },
  { id: "booked", label: "Booked" },
  { id: "declined", label: "Declined" }
];
// How to reach them: what to type in the box, and how to turn that into a link that opens the right app
const METHODS = [
  { id: "instagram", label: "Instagram", hint: "@handle", link: h => `https://instagram.com/${h.replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "")}`, verb: "Open Instagram" },
  { id: "email", label: "Email", hint: "name@example.com", link: h => `mailto:${h}`, verb: "Send an email" },
  { id: "facebook", label: "Facebook", hint: "Page name or link", link: h => (/^https?:/.test(h) ? h : `https://facebook.com/${h.replace(/^@/, "")}`), verb: "Open Facebook" },
  { id: "whatsapp", label: "WhatsApp", hint: "Phone number", link: h => `https://wa.me/${whatsappNumber(h)}`, verb: "Open WhatsApp" },
  { id: "phone", label: "Phone", hint: "Phone number", link: h => `tel:${h.replace(/[^\d+]/g, "")}`, verb: "Call" },
  { id: "website", label: "Website", hint: "Link to their booking form", link: h => (/^https?:/.test(h) ? h : `https://${h}`), verb: "Open their website" },
  { id: "inperson", label: "In person", hint: "Where to find them", link: null },
  { id: "other", label: "Other", hint: "How to reach them", link: null }
];
// UK numbers written 07... become 447... for WhatsApp links
const whatsappNumber = h => { const d = h.replace(/[^\d]/g, ""); return d.startsWith("0") ? `44${d.slice(1)}` : d; };
const ACTIVE = new Set(["new", "contacted", "followup"]); // still to be sorted out
// On the follow-ups: anyone still being sorted out, and anyone booked who has a next step planned
// (there may be more gigs to get from them)
const chasing = c => ACTIVE.has(c.status) || (c.status === "booked" && !!c.nextAction);
const label = (list, id) => list.find(x => x.id === id)?.label || "";

/* ---------- Dates ("YYYY-MM-DD", in the phone's own time zone) ---------- */

const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const today = () => ymd(new Date());
const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
const daysUntil = s => Math.round((parse(s) - parse(today())) / 86400000);
const nice = s => parse(s).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const niceYear = s => parse(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
function whenText(s) {
  if (!s) return "";
  const n = daysUntil(s);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n === -1) return "1 day late";
  if (n < 0) return `${-n} days late`;
  return nice(s);
}
// "today", "in 6 days", "2 days late"
function fromNow(s) {
  const n = daysUntil(s);
  return n === 0 ? "today" : n === 1 ? "tomorrow" : n === -1 ? "1 day late" : n < 0 ? `${-n} days late` : `in ${n} days`;
}
const monthName = ym => { const [y, m] = ym.split("-").map(Number); return new Date(y, m - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" }); };
// "Saturday 19 December" (with the year if it isn't this year's)
const longDate = s => parse(s).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", ...(s.slice(0, 4) !== today().slice(0, 4) ? { year: "numeric" } : {}) });
function gigFromNow(s) {
  const n = daysUntil(s), a = Math.abs(n);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n === -1) return "Yesterday";
  const span = a < 14 ? `${a} days` : a < 60 ? `${Math.round(a / 7)} weeks` : `${Math.round(a / 30.4)} months`;
  return n > 0 ? `In ${span}` : `${span} ago`;
}
// The quick choices for when to do something next
const NEXT = [
  { id: "tomorrow", label: "Tomorrow", days: 1 },
  { id: "3d", label: "In 3 days", days: 3 },
  { id: "1w", label: "In a week", days: 7 },
  { id: "2w", label: "In 2 weeks", days: 14 },
  { id: "pick", label: "Pick a date" },
  { id: "none", label: "No date" }
];

/* ---------- What's in a gig ---------- */

const GIG_STATUSES = [
  { id: "pencilled", label: "Pencilled in" },
  { id: "confirmed", label: "Confirmed" },
  { id: "cancelled", label: "Cancelled" }
];
const GIG_LABELS = { pencilled: "Pencilled in", confirmed: "Confirmed", cancelled: "Cancelled", played: "Played" };
// How a gig shows: a confirmed one that's been and gone has been played. (date "" is no date yet)
const gigState = g => (g.status === "cancelled" ? "cancelled" : g.status === "pencilled" ? "pencilled" : g.date && g.date < today() ? "played" : "confirmed");
const TIMES = [["loadIn", "Load in"], ["doors", "Doors"], ["onStage", "On stage"]];

// Remembered on this phone only (like whether gigs show as a list or a calendar)
const remembered = key => { try { return localStorage.getItem(key); } catch { return null; } };
const remember = (key, v) => { try { localStorage.setItem(key, v); } catch { /* private browsing */ } };

/* ---------- What the app knows ---------- */

const S = {
  user: undefined,       // undefined: still finding out; null: signed out; { email, verified }
  members: null,         // the band list, once we're allowed to see it
  membersError: null,    // why we can't (usually: not on the band list yet)
  me: null,              // their entry on the band list
  contacts: [],
  contactsLoaded: false,
  sync: { offline: false, saving: false },
  view: "due",
  dueFor: "all",         // whose follow-ups: "all" (everyone's, to start with), "me", or a member's email
  find: { text: "", status: "all", type: "all", owner: "all", sort: "next" },
  gigs: [],
  gigsLoaded: false,
  gigsError: null,       // set if the database won't give us the gigs (its rules are from before gigs)
  gigSync: { offline: false, saving: false },
  gigView: remembered("sir-gig-view") === "calendar" ? "calendar" : "list",
  calMonth: "",          // the calendar's month, "YYYY-MM"
  calDay: "",            // and the day picked in it
  showPast: false,
  sheet: null            // what's open over the screen: { kind, id }
};
let stopMembers = null, stopContacts = null, stopGigs = null, retryTimer = null;

/* ---------- Bits for building the page ---------- */

const $ = id => document.getElementById(id);
const main = $("main");

// el("button", { class: "x", onclick: fn }, "text", child, ...)
function el(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "value") e.value = v;
    else if (k === "checked" || k === "disabled" || k === "hidden" || k === "required") e[k] = !!v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
}

// A row of buttons where one is picked (like radio buttons, but big enough for thumbs)
function choice(name, options, value, onPick) {
  const group = el("div", { class: "choice", role: "radiogroup", "aria-label": name });
  const set = v => {
    group.dataset.value = v ?? "";
    for (const b of group.children) b.setAttribute("aria-checked", String(b.dataset.id === v));
  };
  for (const o of options) {
    group.append(el("button", { type: "button", role: "radio", "data-id": o.id, class: o.class || null,
      onclick: () => { set(o.id); onPick?.(o.id); } }, o.label));
  }
  set(value);
  group.pick = set;
  group.value = () => group.dataset.value || "";
  return group;
}

// Rebuild part of the screen without losing which button they were on
function rebuild(container, build) {
  const had = container.contains(document.activeElement) ? document.activeElement.dataset.id : null;
  container.replaceChildren(build());
  if (had) container.querySelector(`[data-id="${CSS.escape(had)}"]`)?.focus({ preventScroll: true });
}

function field(text, control, note) {
  return el("label", { class: "field" }, el("span", { class: "field-name" }, text), control, note ? el("span", { class: "field-note" }, note) : null);
}
function group(text, control) {
  return el("fieldset", { class: "field" }, el("legend", { class: "field-name" }, text), control);
}

let toastTimer = null;
function toast(text) {
  const t = $("toast");
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2800);
}

const nameOf = email => S.members?.find(m => m.email === email)?.name || email || "Nobody";
const byName = (a, b) => String(a.name ?? "").localeCompare(String(b.name ?? ""), "en-GB", { sensitivity: "base" });
const contact = id => S.contacts.find(c => c.id === id);
const methodOf = id => METHODS.find(m => m.id === id);
const statusTag = id => el("span", { class: `status s-${id}` }, label(STATUSES, id) || "Not contacted");
const gig = id => S.gigs.find(g => g.id === id);
const linkedTo = g => (g.contacts || []).map(contact).filter(Boolean);
const gigName = g => g.venue || g.night || linkedTo(g)[0]?.name || "Gig";
const gigKey = g => `${g.date || "9999-12-31"} ${g.onStage || g.doors || g.loadIn || "99:99"} ${gigName(g).toLowerCase()}`; // (no date yet goes last)
const byGigDate = (a, b) => (gigKey(a) < gigKey(b) ? -1 : gigKey(a) > gigKey(b) ? 1 : 0);
const gigTag = g => el("span", { class: `status g-${gigState(g)}` }, GIG_LABELS[gigState(g)]);
// Their next gig that's still on: the soonest, otherwise one with no date yet
const nextGigOf = c => S.gigs.filter(g => (g.contacts || []).includes(c.id) && g.status !== "cancelled" && (!g.date || g.date >= today())).sort(byGigDate)[0];
// "Sam", "Sam and Kate", "Sam, Kate and Josh"
const listOf = names => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/* ---------- Starting up, and who's signed in ---------- */

/* ---------- When something goes wrong, say so on the screen rather than sit there ---------- */

const problems = [];
function report(what, err) {
  if (!err || err === "Script error.") return; // (an error from another site's script: nothing to show)
  const text = `${what}: ${[err.code, err.message || String(err)].filter(Boolean).join(" ")}`;
  problems.push(text);
  console.error(what, err);
  let box = $("trouble");
  if (!box) { box = el("div", { id: "trouble", class: "trouble", role: "alert" }); document.body.append(box); }
  box.replaceChildren(
    el("p", {}, "Something went wrong. A screenshot of this will help get it fixed."),
    el("p", { class: "trouble-text" }, text),
    el("div", { class: "pair" },
      el("button", { type: "button", onclick: () => location.reload() }, "Reload"),
      el("button", { type: "button", onclick: () => box.remove() }, "Hide")));
}
const safely = (what, fn) => { try { fn(); } catch (e) { report(what, e); } };
window.addEventListener("error", e => report("Error", e.error || e.message));
window.addEventListener("unhandledrejection", e => report("Error", e.reason));

// Still on "Loading…" after 12 seconds: say what it's waiting for, and offer a way out
let loadingSince = 0;
function watchForStuck() {
  const loading = main.querySelector(".loading");
  if (!loading) { loadingSince = 0; return; }
  if (!loadingSince) loadingSince = Date.now();
  if (Date.now() - loadingSince < 12000 || main.querySelector(".stuck")) return;
  const waiting = S.user === undefined ? "the check on who's signed in" : !S.members ? "the band list" : !S.contactsLoaded ? "the contacts" : !S.gigsLoaded ? "the gigs" : "the page";
  loading.after(el("div", { class: "stuck", role: "status" },
    el("p", {}, `This is taking a while. Still waiting for ${waiting}${navigator.onLine ? "" : " (this phone looks to be offline)"}.`),
    problems.length ? el("p", { class: "trouble-text" }, problems.at(-1)) : null,
    el("div", { class: "pair" },
      el("button", { type: "button", class: "primary", onclick: () => location.reload() }, "Reload"),
      el("button", { type: "button", onclick: () => B.startFresh() }, "Start fresh")),
    el("p", { class: "aside" }, "If Reload doesn't help, Start fresh clears the copy of the band's data kept on this phone and loads it again. Anything changed on this phone without signal and not yet saved would be lost.")));
}

function start() {
  window.sirStarted = true;
  setInterval(watchForStuck, 2000);
  if (!B.configured) return showNotSetUp();
  B.onWriteError(e => toast(e?.code === "permission-denied" && S.me?.readOnly ? "You have read-only access, so that wasn't saved."
    : e?.code === "permission-denied"
    ? "That wasn't saved: the database turned it down. Are you still on the band list?"
    : `That wasn't saved (${e?.code || e?.message || "unknown problem"}). Try again.`));
  B.watchUser(u => {
    const before = S.user?.email;
    S.user = u;
    if (!u || u.email !== before) stopData();
    route();
  });
  window.addEventListener("online", showSync);
  window.addEventListener("offline", showSync);
}

function stopData() {
  stopMembers?.();
  stopMembers = null;
  stopTheRest();
  Object.assign(S, { members: null, membersError: null, me: null });
  clearInterval(retryTimer);
  retryTimer = null;
}

// Stop listening to the contacts and gigs (signed out, or off the band list)
function stopTheRest() {
  stopContacts?.();
  stopGigs?.();
  stopContacts = stopGigs = null;
  Object.assign(S, { contacts: [], contactsLoaded: false, gigs: [], gigsLoaded: false, gigsError: null });
}

function watchBandList() {
  stopMembers?.();
  S.membersError = null;
  stopMembers = B.watchMembers(list => {
    S.members = list.sort(byName);
    S.membersError = null;
    S.me = list.find(m => m.email === S.user.email) || null;
    if (S.me && !stopContacts) watchTheContacts();
    if (S.me && !stopGigs && !S.gigsError) watchTheGigs();
    if (!S.me) stopTheRest();
    safely("Showing the band list", route);
  }, err => {
    S.members = null;
    S.me = null;
    S.membersError = err;
    stopMembers = null;
    stopTheRest();
    route();
  });
}

function watchTheContacts() {
  stopContacts = B.watchContacts((list, sync) => {
    S.contacts = list;
    S.contactsLoaded = true;
    S.sync = sync;
    safely("Showing the contacts", refresh);
    safely("Opening the linked contact", openLinked);
  }, err => {
    stopContacts = null;
    if (err?.code !== "permission-denied") toast(`Couldn't load the contacts (${err?.code || err?.message}).`);
  });
}

function watchTheGigs() {
  S.gigsError = null;
  stopGigs = B.watchGigs((list, sync) => {
    S.gigs = list;
    S.gigsLoaded = true;
    S.gigSync = sync;
    safely("Showing the gigs", refresh);
  }, err => {
    // (If they're on the band list and still can't see gigs, the database rules are from before gigs)
    stopGigs = null;
    S.gigsError = err;
    S.gigsLoaded = true;
    refresh();
  });
}

// Show whichever screen fits where they've got to
let showing = null;
function route() {
  const u = S.user;
  let screen;
  if (u === undefined) screen = "loading";
  else if (!u) screen = "signin";
  else if (!u.verified) screen = "confirm";
  else {
    if (!stopMembers && !S.membersError && !S.members) watchBandList();
    if (S.membersError) screen = "notlisted";
    else if (!S.members) screen = "loading";
    else if (!S.me) screen = "startband";
    else screen = "app";
  }
  if (screen !== "notlisted") { clearInterval(retryTimer); retryTimer = null; }
  $("tabs").hidden = screen !== "app";
  if (screen === "app") {
    if (showing !== "app") { showing = "app"; showView(S.view); }
    else refresh();
    return;
  }
  closeSheet();
  if (screen === showing && screen !== "loading") return; // (don't wipe what they're typing)
  showing = screen;
  ({ loading: showLoading, signin: showSignIn, confirm: showConfirm, notlisted: showNotListed, startband: showStartBand })[screen]();
}

function page(...kids) {
  main.replaceChildren(el("section", { class: "gate" }, ...kids));
}

function showLoading() { main.replaceChildren(el("p", { class: "loading" }, "Loading…")); }

function showNotSetUp() {
  page(el("h2", {}, "Not connected yet"),
    el("p", {}, "This copy of the app isn't connected to a database. Follow the setup guide in the project's README to connect it to Firebase."));
}

function authProblem(e) {
  const code = e?.code || "";
  if (/invalid-credential|wrong-password|user-not-found|invalid-login/.test(code)) return "That email and password don't match. Check them, or reset your password.";
  if (/email-already-in-use/.test(code)) return "There's already an account with that email. Sign in instead.";
  if (/weak-password|password-does-not-meet/.test(code)) return "Use a password of at least 6 characters.";
  if (/invalid-email/.test(code)) return "That doesn't look like an email address.";
  if (/missing-password/.test(code)) return "Type your password.";
  if (/too-many-requests/.test(code)) return "Too many tries. Wait a few minutes, or reset your password.";
  if (/network-request-failed/.test(code)) return "No connection. Check your signal and try again.";
  if (/operation-not-allowed/.test(code)) return "Email and password sign-in isn't turned on in Firebase yet (setup guide, step 2).";
  return `Something went wrong (${code || e?.message || "unknown"}). Try again.`;
}

function showSignIn(mode = "signin") {
  const creating = mode === "create";
  const email = el("input", { type: "email", autocomplete: "email", required: true, inputmode: "email", autocapitalize: "off", spellcheck: "false" });
  const password = el("input", { type: "password", autocomplete: creating ? "new-password" : "current-password", required: true, minlength: "6" });
  const problem = el("p", { class: "problem", role: "alert", hidden: true });
  const go = el("button", { type: "submit", class: "primary wide" }, creating ? "Create account" : "Sign in");
  const form = el("form", { class: "stack", novalidate: true, onsubmit: async ev => {
    ev.preventDefault();
    problem.hidden = true;
    if (!email.value.trim()) { problem.textContent = "Type your email address."; problem.hidden = false; return; }
    go.disabled = true;
    try {
      if (creating) await B.signUp(email.value, password.value);
      else await B.signIn(email.value, password.value);
    } catch (e) {
      problem.textContent = authProblem(e);
      problem.hidden = false;
    } finally { go.disabled = false; }
  } },
    field("Email", email),
    field("Password", password, creating ? "At least 6 characters" : null),
    problem, go);
  const forgot = el("button", { type: "button", class: "link", onclick: async () => {
    problem.hidden = true;
    if (!email.value.trim()) { problem.textContent = "Type your email address above first, then tap this again."; problem.hidden = false; return; }
    try {
      await B.resetPassword(email.value);
      toast(`If there's an account for ${email.value.trim()}, a link to reset the password is on its way. Check spam too.`);
    } catch (e) { problem.textContent = authProblem(e); problem.hidden = false; }
  } }, "Forgot your password?");
  page(
    el("h2", {}, creating ? "Create your account" : "Gig contacts"),
    el("p", { class: "lede" }, creating
      ? "Use the email address the band added you with. We'll send a link to it to check it's yours."
      : "Promoters, venues and bands to get in touch with, and who's chasing who."),
    form,
    creating ? null : forgot,
    el("p", { class: "switch" }, creating ? "Already have an account? " : "First time here? ",
      el("button", { type: "button", class: "link", onclick: () => { showSignIn(creating ? "signin" : "create"); showing = "signin"; } },
        creating ? "Sign in" : "Create your account"))
  );
  email.focus();
}

function showConfirm() {
  const busy = el("button", { type: "button", class: "primary wide", onclick: async () => {
    busy.disabled = true;
    try {
      const u = await B.checkConfirmed();
      if (u?.verified) { S.user = u; route(); }
      else toast("Not confirmed yet. Open the link in the email first.");
    } catch (e) { toast(authProblem(e)); } finally { busy.disabled = false; }
  } }, "I've confirmed it");
  page(
    el("h2", {}, "Confirm your email"),
    el("p", { class: "lede" }, "We've sent a link to ", el("b", {}, S.user.email), ". Open it (check your spam folder too), then come back here."),
    el("div", { class: "stack" }, busy,
      el("button", { type: "button", class: "wide", onclick: async () => {
        try { await B.sendCheckAgain(); toast("Sent it again."); } catch (e) { toast(authProblem(e)); }
      } }, "Send the link again"),
      el("button", { type: "button", class: "link", onclick: () => B.signOut() }, "Use a different email"))
  );
}

function showNotListed() {
  const again = () => { S.membersError = null; showing = null; route(); };
  retryTimer = retryTimer || setInterval(again, 20000);
  const denied = S.membersError?.code === "permission-denied";
  page(
    el("h2", {}, "Nearly there"),
    el("p", { class: "lede" }, "You're signed in as ", el("b", {}, S.user.email), ", but that email isn't on the band list yet. Ask whoever looks after the list to add it, then tap Check again."),
    denied ? null : el("p", { class: "problem" }, `(The database said: ${S.membersError?.code || S.membersError?.message}.)`),
    el("div", { class: "stack" },
      el("button", { type: "button", class: "primary wide", onclick: again }, "Check again"),
      el("button", { type: "button", class: "link", onclick: () => B.signOut() }, "Sign out")),
    el("p", { class: "aside" }, "Setting this up for the band? Put your email address in the database rules first (step 4 of the setup guide), then tap Check again.")
  );
}

function showStartBand() {
  const name = el("input", { type: "text", autocomplete: "given-name", maxlength: "40", required: true });
  page(
    el("h2", {}, "Start the band list"),
    el("p", { class: "lede" }, "You're the first one in. Add your name, then you can add the rest of the band."),
    el("form", { class: "stack", onsubmit: async ev => {
      ev.preventDefault();
      if (!name.value.trim()) return toast("Type your name first.");
      try {
        await B.saveMember(S.user.email, { name: name.value.trim(), admin: true }, S.user.email);
      } catch (e) {
        toast(e?.code === "permission-denied" ? "The database rules don't list your email as the person setting this up (setup guide, step 4)." : `That didn't work (${e?.code || e?.message}).`);
      }
    } }, field("Your name", name), el("button", { type: "submit", class: "primary wide" }, "Start the band list"))
  );
  name.focus();
}

/* ---------- The app: tabs and screens ---------- */

$("tabs").addEventListener("click", ev => {
  const b = ev.target.closest("button[data-view]");
  if (!b) return;
  if (b.dataset.view === "add") return openForm(null);
  showView(b.dataset.view);
});

const VIEWS = {};
let current = null; // the screen showing: { update }
function showView(name) {
  S.view = name;
  for (const b of $("tabs").querySelectorAll("button[data-view]")) {
    if (b.dataset.view === name) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  }
  current = VIEWS[name]();
  main.replaceChildren(current.root);
  current.update();
  main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
  showSync();
}

// Something changed (a contact, the band list): bring what's showing up to date
function refresh() {
  if (showing !== "app") return;
  current?.update();
  if (S.sheet?.kind === "contact") showContact(S.sheet.id, true);
  if (S.sheet?.kind === "gig") showGig(S.sheet.id, true);
  updateBadge();
  showSync();
}

function showSync() {
  const s = $("sync");
  const offline = (S.sync.offline || S.gigSync.offline) && !navigator.onLine;
  s.hidden = !(offline || S.sync.saving || S.gigSync.saving) || showing !== "app";
  s.textContent = offline ? "Offline: changes are kept on this phone" : "Saving…";
  s.className = `sync${offline ? " off" : ""}`;
}

// Mine, still being sorted out, with a date that's today or gone
function dueFor(owner) {
  const t = today();
  return S.contacts.filter(c => chasing(c) && c.nextAction && c.nextAction <= t && (owner === "all" || c.owner === owner));
}
function updateBadge() {
  const b = $("tabs").querySelector('[data-view="due"]');
  const n = S.me ? dueFor(S.me.email).length : 0;
  b.dataset.badge = n ? String(n) : "";
  b.setAttribute("aria-label", n ? `Follow-ups, ${n} due` : "Follow-ups");
}

/* ---------- Follow-ups: the setlist ---------- */

VIEWS.due = () => {
  const who = el("div", { class: "who" });
  const sheet = el("div");
  const update = () => {
    // (anyone ticked "Hide from Follow-ups" in the Band tab, like an assistant's login, isn't in the names)
    const owners = [{ id: "all", label: "Everyone" }, { id: "me", label: "You" }, ...S.members.filter(m => m.email !== S.me.email && !m.hideFromFollowUps && !m.readOnly).map(m => ({ id: m.email, label: m.name }))];
    if (!owners.some(o => o.id === S.dueFor)) S.dueFor = "all";
    rebuild(who, () => choice("Whose follow-ups", owners, S.dueFor, v => { S.dueFor = v; update(); }));
    const owner = S.dueFor === "me" ? S.me.email : S.dueFor;
    const all = owner === "all";
    const mine = S.contacts.filter(c => chasing(c) && (all || c.owner === owner));
    const t = today(), soon = addDays(t, 14);
    const byDate = (a, b) => (a.nextAction < b.nextAction ? -1 : a.nextAction > b.nextAction ? 1 : byName(a, b));
    const due = mine.filter(c => c.nextAction && c.nextAction <= t).sort(byDate);
    const coming = mine.filter(c => c.nextAction > t && c.nextAction <= soon).sort(byDate);
    const later = mine.filter(c => c.nextAction > soon).sort(byDate);
    const undated = mine.filter(c => !c.nextAction).sort(byName);
    const title = S.dueFor === "me" ? "Your follow-ups" : all ? "Everyone's follow-ups" : `${nameOf(owner)}'s follow-ups`;
    const set = (heading, list, empty) => [
      el("h3", { class: "set-head" }, heading, list.length ? el("span", { class: "set-count" }, ` (${list.length})`) : null),
      list.length ? el("ul", { class: "set" }, list.map(c => setItem(c, all))) : el("p", { class: "set-empty" }, empty)
    ];
    if (!S.contactsLoaded) return sheet.replaceChildren(el("p", { class: "loading" }, "Loading…"));
    if (!S.contacts.length) {
      return sheet.replaceChildren(paper(el("h2", { class: "setlist-title" }, title),
        el("p", { class: "set-empty big" }, "No contacts yet."),
        el("p", { class: "set-empty" }, "Add the first promoter, venue or band you want to get in touch with. It'll show up here when it's your turn to do something."),
        el("button", { type: "button", class: "primary", onclick: () => openForm(null) }, "Add a contact")));
    }
    sheet.replaceChildren(paper(
      el("h2", { class: "setlist-title" }, title),
      set("Due", due, "Nothing due. Nice."),
      set("Coming up", coming, "Nothing in the next two weeks."),
      later.length ? set("Later", later, "") : null,
      set("No date set", undated, all ? "Everything's got a date." : "Everything you're looking after has a date.")
    ));
  };
  return { root: el("div", { class: "view" }, who, sheet), update };
};

// Whether someone's name is offered on the Follow-ups page (untick for an assistant's login, say)
function hideToggle(m) {
  const box = el("input", { type: "checkbox", checked: !!m.hideFromFollowUps, onchange: async () => {
    try {
      await B.updateMember(m.email, { hideFromFollowUps: box.checked });
      toast(box.checked ? `${m.name} is hidden from Follow-ups.` : `${m.name} is back on Follow-ups.`);
    } catch (e) {
      box.checked = !box.checked;
      toast(`That didn't work (${e?.code || e?.message}).`);
    }
  } });
  return el("label", { class: "tick m-hide" }, box, el("span", {}, "Hide from Follow-ups"));
}

// "Are you sure?", asked on the page in place of the button, not in a browser pop-up
// (some browsers and assistants block those pop-ups or cancel them without asking)
function askFirst(button, question, yes, act) {
  const keep = el("button", { type: "button", onclick: () => { box.replaceWith(button); button.focus(); } }, "Cancel");
  const box = el("div", { class: "ask", role: "group", "aria-label": question },
    el("p", {}, question),
    el("div", { class: "ask-buttons" }, el("button", { type: "button", class: "danger-solid", onclick: act }, yes), keep));
  button.replaceWith(box);
  keep.focus();
}

// A sheet of paper, taped down at the top corners
function taped(cls, ...kids) {
  return el("section", { class: cls }, el("span", { class: "strip left", "aria-hidden": "true" }), el("span", { class: "strip right", "aria-hidden": "true" }), ...kids);
}
function paper(...kids) { return taped("setlist", ...kids); }

function setItem(c, showOwner) {
  const n = c.nextAction ? daysUntil(c.nextAction) : null;
  const gigWith = nextGigOf(c);
  return el("li", { class: "set-item" },
    el("button", { type: "button", class: "set-open", onclick: () => showContact(c.id) },
      el("span", { class: "set-name" }, c.name),
      el("span", { class: "set-sub" },
        el("span", {}, label(TYPES, c.type)),
        c.venue ? el("span", {}, c.venue) : null,
        showOwner ? el("span", {}, nameOf(c.owner)) : null,
        gigWith ? el("span", {}, gigWith.date ? `Gig ${nice(gigWith.date)}` : "Gig, no date yet")
          : c.status === "booked" ? el("span", {}, "Booked") : null)),
    c.nextAction ? el("span", { class: `when${n < 0 ? " late" : n === 0 ? " now" : ""}` }, whenText(c.nextAction)) : el("span", { class: "when" }, label(STATUSES, c.status)),
    el("button", { type: "button", class: "log", onclick: () => openLog(c.id) }, "Log"));
}

/* ---------- All the contacts ---------- */

VIEWS.contacts = () => {
  const f = S.find;
  const search = el("input", { type: "search", value: f.text, placeholder: "Search names, venues and notes", "aria-label": "Search", oninput: () => { f.text = search.value; update(); } });
  const statuses = el("div", { class: "scroller" });
  const type = el("select", { "aria-label": "Type", onchange: () => { f.type = type.value; update(); } },
    el("option", { value: "all" }, "All types"), ...TYPES.map(t => el("option", { value: t.id }, `${t.label}s`)));
  type.value = f.type;
  let ownersKey = "";
  const owner = el("select", { "aria-label": "Looked after by", onchange: () => { f.owner = owner.value; update(); } });
  const sort = el("select", { "aria-label": "Order", onchange: () => { f.sort = sort.value; update(); } },
    el("option", { value: "next" }, "Next step"), el("option", { value: "name" }, "A to Z"), el("option", { value: "recent" }, "Latest"));
  const count = el("p", { class: "count" });
  const list = el("ul", { class: "list" });
  const update = () => {
    const text = f.text.trim().toLowerCase();
    const matching = S.contacts.filter(c => (!text || [c.name, c.venue, c.notes, c.handle].some(v => (v || "").toLowerCase().includes(text)))
      && (f.type === "all" || c.type === f.type) && (f.owner === "all" || c.owner === f.owner));
    const counts = Object.fromEntries(STATUSES.map(s => [s.id, matching.filter(c => c.status === s.id).length]));
    rebuild(statuses, () => choice("Status", [{ id: "all", label: `All ${matching.length}` }, ...STATUSES.map(s => ({ id: s.id, label: `${s.label} ${counts[s.id]}` }))], f.status, v => { f.status = v; update(); }));
    const key = S.members.map(m => m.email + m.name).join("|");
    if (key !== ownersKey) {
      ownersKey = key;
      owner.replaceChildren(el("option", { value: "all" }, "Anyone's"), ...S.members.filter(m => !m.readOnly).map(m => el("option", { value: m.email }, m.email === S.me.email ? "Yours" : `${m.name}'s`)));
      if (!S.members.some(m => m.email === f.owner)) f.owner = "all";
      owner.value = f.owner;
    }
    sort.value = f.sort;
    const shown = matching.filter(c => f.status === "all" || c.status === f.status);
    const order = {
      name: byName,
      recent: (a, b) => (b.updated?.seconds || 9e12) - (a.updated?.seconds || 9e12),
      next: (a, b) => (a.nextAction || "9") < (b.nextAction || "9") ? -1 : (a.nextAction || "9") > (b.nextAction || "9") ? 1 : byName(a, b)
    }[f.sort];
    shown.sort(order);
    count.textContent = !S.contactsLoaded ? "Loading…" : S.contacts.length === 0 ? "" : `${shown.length} ${shown.length === 1 ? "contact" : "contacts"}`;
    if (S.contactsLoaded && !S.contacts.length) {
      list.replaceChildren(el("li", { class: "empty" }, el("p", {}, "No contacts yet. Add the first promoter, venue or band you want to play for."),
        el("button", { type: "button", class: "primary", onclick: () => openForm(null) }, "Add a contact")));
      return;
    }
    list.replaceChildren(...shown.map(c => {
      const n = c.nextAction ? daysUntil(c.nextAction) : null;
      return el("li", {}, el("button", { type: "button", class: "row", onclick: () => showContact(c.id) },
        el("span", { class: "row-main" },
          el("span", { class: "row-name" }, c.name),
          el("span", { class: "row-sub" }, el("span", {}, label(TYPES, c.type)), c.venue ? el("span", {}, c.venue) : null)),
        el("span", { class: "row-side" },
          statusTag(c.status),
          c.nextAction && chasing(c) ? el("span", { class: `when${n < 0 ? " late" : n === 0 ? " now" : ""}` }, whenText(c.nextAction)) : null,
          el("span", { class: "who-tag", title: nameOf(c.owner) }, nameOf(c.owner)))));
    }));
  };
  return { root: el("div", { class: "view" }, search, statuses, el("div", { class: "row-of" }, type, owner, sort), count, list), update };
};

/* ---------- Gigs: a list, or a calendar taped to the wall ---------- */

VIEWS.gigs = () => {
  const mode = choice("Show gigs as", [{ id: "list", label: "List" }, { id: "calendar", label: "Calendar" }], S.gigView, v => {
    S.gigView = v;
    remember("sir-gig-view", v);
    update();
  });
  const add = el("button", { type: "button", class: "primary", onclick: () => openGigForm(null, { date: S.gigView === "calendar" ? S.calDay : "" }) }, "Add a gig");
  const body = el("div");
  const update = () => {
    add.hidden = !!S.gigsError;
    if (S.gigsError) return body.replaceChildren(gigsOff());
    if (!S.gigsLoaded) return body.replaceChildren(el("p", { class: "loading" }, "Loading…"));
    rebuild(body, () => (S.gigView === "calendar" ? gigCalendar() : gigList()));
  };
  return { root: el("div", { class: "view gigs" }, el("div", { class: "gig-bar" }, mode, add), body), update };
};

// The database turned the gigs down: on the band list, so its rules must be from before gigs existed
function gigsOff() {
  const denied = S.gigsError?.code === "permission-denied";
  const admins = S.members.filter(m => m.admin && m.email !== S.me.email).map(m => m.name);
  return el("div", { class: "gig-empty" },
    el("p", { class: "big" }, denied ? "Gigs aren't switched on yet" : "Couldn't load the gigs"),
    el("p", {}, !denied ? `The database said: ${S.gigsError?.code || S.gigsError?.message}.`
      : S.me.admin ? "The database rules need updating first. Copy everything in firestore.rules from the project on GitHub, paste it over the rules in Firebase (Firestore Database, then the Rules tab), put your email back on line 12, and press Publish."
        : `The database rules need updating first. Ask ${listOf(admins) || "whoever set the app up"} to update them (step 4 of the setup guide).`),
    el("button", { type: "button", class: "primary", onclick: () => {
      stopGigs?.();
      stopGigs = null;
      S.gigsLoaded = false;
      watchTheGigs();
      current?.update();
    } }, "Try again"));
}

function gigList() {
  const t = today();
  const coming = S.gigs.filter(g => g.date && g.date >= t).sort(byGigDate);
  const undated = S.gigs.filter(g => !g.date).sort(byGigDate);
  const past = S.gigs.filter(g => g.date && g.date < t).sort(byGigDate).reverse();
  if (!S.gigs.length) {
    return el("div", { class: "gig-empty" }, el("p", { class: "big" }, "No gigs yet."),
      el("p", {}, "When someone books you, add the gig here, or from their page in Contacts."));
  }
  return el("div", {},
    coming.length ? byMonth(coming) : undated.length ? null : el("p", { class: "gig-empty" }, "Nothing coming up."),
    undated.length ? [el("h3", { class: "month-head" }, "No date yet"), el("ul", { class: "gig-list" }, undated.map(gigRow))] : null,
    past.length ? el("button", { type: "button", class: "wide show-past", "data-id": "past", "aria-expanded": String(S.showPast),
      onclick: () => { S.showPast = !S.showPast; current.update(); } }, S.showPast ? "Hide past gigs" : `Show past gigs (${past.length})`) : null,
    past.length && S.showPast ? byMonth(past) : null);
}

// Gigs under a heading for each month
function byMonth(list) {
  const out = [];
  let month = "", ul = null;
  for (const g of list) {
    if (g.date.slice(0, 7) !== month) {
      month = g.date.slice(0, 7);
      ul = el("ul", { class: "gig-list" });
      out.push(el("h3", { class: "month-head" }, monthName(month)), ul);
    }
    ul.append(gigRow(g));
  }
  return out;
}

// One gig: the date on a strip of tape, where, who and when
function gigRow(g) {
  const d = g.date ? parse(g.date) : null, name = gigName(g);
  const others = linkedTo(g).filter(c => c.name !== name && c.name !== g.night).map(c => c.name);
  const time = g.onStage ? `On stage ${g.onStage}` : g.doors ? `Doors ${g.doors}` : g.loadIn ? `Load in ${g.loadIn}` : "";
  return el("li", {}, el("button", { type: "button", class: `gig-row is-${gigState(g)}`, "data-id": g.id, onclick: () => showGig(g.id) },
    d ? el("span", { class: "stub" },
      el("span", { class: "stub-day" }, d.toLocaleDateString("en-GB", { weekday: "short" })),
      el("span", { class: "stub-num" }, d.getDate()),
      el("span", { class: "stub-month" }, d.toLocaleDateString("en-GB", { month: "short" })))
      : el("span", { class: "stub tbc" }, el("span", { class: "stub-num" }, "TBC")),
    el("span", { class: "gig-main" },
      el("span", { class: "gig-name" }, name),
      el("span", { class: "gig-sub" },
        g.venue && g.night ? el("span", {}, g.night) : null,
        others.length ? el("span", {}, others.join(", ")) : null,
        time ? el("span", {}, time) : null,
        g.fee ? el("span", {}, g.fee) : null)),
    gigTag(g)));
}

function gigCalendar() {
  const t = today(), thisMonth = t.slice(0, 7);
  if (!S.calMonth) S.calMonth = thisMonth;
  const [y, m] = S.calMonth.split("-").map(Number);
  const onDay = d => S.gigs.filter(g => g.date === d).sort(byGigDate);
  // The day picked: today in this month, otherwise the month's first gig, otherwise the 1st
  if (S.calDay.slice(0, 7) !== S.calMonth) {
    S.calDay = S.calMonth === thisMonth ? t : S.gigs.map(g => g.date).filter(d => d.startsWith(S.calMonth)).sort()[0] || `${S.calMonth}-01`;
  }
  const go = months => { S.calMonth = ymd(new Date(y, m - 1 + months, 1)).slice(0, 7); current.update(); };
  const cells = [];
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7; // (weeks start on Monday)
  for (let i = 0; i < lead; i++) cells.push(el("span", { class: "cal-blank" }));
  const days = new Date(y, m, 0).getDate();
  for (let n = 1; n <= days; n++) {
    const d = `${S.calMonth}-${String(n).padStart(2, "0")}`, list = onDay(d);
    const says = list.map(g => `${gigName(g)}, ${GIG_LABELS[gigState(g)].toLowerCase()}`).join("; ");
    cells.push(el("button", {
      type: "button", "data-id": d, class: `cal-day${d === t ? " today" : ""}${d < t ? " gone" : ""}`,
      "aria-pressed": String(d === S.calDay), "aria-current": d === t ? "date" : null,
      "aria-label": `${longDate(d)}${says ? `: ${says}` : ""}`,
      onclick: () => { S.calDay = d; current.update(); }
    },
      el("span", { class: "cal-num" }, n),
      list.slice(0, 2).map(g => el("span", { class: `cal-gig is-${gigState(g)}` }, gigName(g))),
      list.length > 2 ? el("span", { class: "cal-more" }, `+${list.length - 2}`) : null));
  }
  while (cells.length % 7) cells.push(el("span", { class: "cal-blank" })); // (finish the last week)
  const picked = onDay(S.calDay);
  const undated = S.gigs.filter(g => !g.date).sort(byGigDate);
  return el("div", {},
    taped("planner",
      el("div", { class: "cal-head" },
        el("button", { type: "button", class: "cal-nav", "data-id": "prev", "aria-label": "Previous month", onclick: () => go(-1) }, el("span", { class: "chev back" })),
        el("h3", { class: "cal-title", "aria-live": "polite" }, monthName(S.calMonth)),
        el("button", { type: "button", class: "cal-nav", "data-id": "next", "aria-label": "Next month", onclick: () => go(1) }, el("span", { class: "chev" }))),
      el("div", { class: "cal-week", "aria-hidden": "true" }, ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(w => el("span", {}, w))),
      el("div", { class: "cal-grid" }, cells),
      S.calMonth !== thisMonth ? el("button", { type: "button", class: "small cal-back", onclick: () => { S.calMonth = thisMonth; S.calDay = t; current.update(); } }, "Back to this month") : null),
    el("section", { class: "day-panel", "aria-label": "The day picked" },
      el("h3", {}, longDate(S.calDay)),
      picked.length ? el("ul", { class: "gig-list" }, picked.map(gigRow)) : el("p", { class: "gig-empty" }, "Nothing on."),
      el("button", { type: "button", class: "small", "data-id": "add-day", onclick: () => openGigForm(null, { date: S.calDay }) }, `Add a gig on ${nice(S.calDay)}`)),
    undated.length ? el("section", { class: "day-panel undated" },
      el("h3", {}, "No date yet"),
      el("ul", { class: "gig-list" }, undated.map(gigRow))) : null);
}

/* ---------- The band ---------- */

VIEWS.band = () => {
  const list = el("ul", { class: "members" });
  const adding = el("div");
  const update = () => {
    const admin = !!S.me.admin;
    list.replaceChildren(...S.members.map(m => el("li", {},
      el("span", { class: "m-name" }, m.name, m.email === S.me.email ? " (you)" : ""),
      el("span", { class: "m-email" }, m.email),
      m.admin ? el("span", { class: "m-role" }, "Looks after the band list") : null,
      m.readOnly ? el("span", { class: "m-role" }, "Read only: sees everything, changes nothing") : admin ? hideToggle(m) : m.hideFromFollowUps ? el("span", { class: "m-role" }, "Hidden from Follow-ups") : null,
      admin && m.email !== S.me.email ? el("button", { type: "button", class: "small", onclick: ev => askFirst(ev.currentTarget,
        `Take ${m.name} off the band list? They won't be able to see or change anything. Their contacts stay, still marked as theirs.`, "Yes, take them off", async () => {
          try { await B.removeMember(m.email); toast(`${m.name} is off the band list.`); } catch (e) { toast(`That didn't work (${e?.code || e?.message}).`); }
        }) }, "Remove") : null)));
    adding.replaceChildren(admin ? addMemberForm() : el("p", { class: "aside" }, "To add someone to the band, ask ", S.members.filter(m => m.admin).map(m => m.name).join(" or ") || "whoever set this up", "."));
  };
  const link = location.origin + location.pathname;
  const root = el("div", { class: "view band" },
    el("h2", {}, "The band"),
    list,
    adding,
    el("h3", {}, "Share the app"),
    el("p", {}, "Send the band this link. They sign in with the email you added them with."),
    el("div", { class: "copyline" }, el("input", { type: "text", readonly: true, value: link, "aria-label": "The app's link" }),
      el("button", { type: "button", onclick: async () => {
        try { await navigator.clipboard.writeText(link); toast("Link copied."); } catch { toast("Press and hold the link to copy it."); }
      } }, "Copy")),
    el("p", { class: "aside" }, "To keep it on your phone's home screen: on an iPhone, open it in Safari, tap Share, then Add to Home Screen. On Android, open it in Chrome, tap the three dots, then Add to Home screen."),
    el("h3", {}, "Back up"),
    el("p", {}, "Download the contacts or the gigs as a spreadsheet file (CSV) that opens in Excel, Numbers or Google Sheets."),
    el("div", { class: "pair" },
      el("button", { type: "button", onclick: downloadContacts }, "Download the contacts"),
      el("button", { type: "button", onclick: downloadGigs }, "Download the gigs")),
    el("h3", {}, "You"),
    el("p", {}, "Signed in as ", el("b", {}, S.user.email), "."),
    el("button", { type: "button", onclick: () => B.signOut() }, "Sign out"));
  return { root, update };
};

function addMemberForm() {
  const name = el("input", { type: "text", maxlength: "40", required: true, autocomplete: "off" });
  const email = el("input", { type: "email", inputmode: "email", autocapitalize: "off", spellcheck: "false", required: true, autocomplete: "off" });
  const admin = el("input", { type: "checkbox" });
  const readOnly = el("input", { type: "checkbox" });
  return el("form", { class: "stack add-member", onsubmit: async ev => {
    ev.preventDefault();
    const e = email.value.trim().toLowerCase(), n = name.value.trim();
    if (!n || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return toast("Type their name and email address.");
    try {
      await B.saveMember(e, { name: n, admin: admin.checked && !readOnly.checked, readOnly: readOnly.checked }, S.user.email);
      toast(readOnly.checked ? `${n} is on the band list, read only.` : `${n} is on the band list. Send them the link.`);
      name.value = email.value = "";
      admin.checked = readOnly.checked = false;
    } catch (err) { toast(err?.code === "permission-denied" ? "The database didn't let you change the band list." : `That didn't work (${err?.code || err?.message}).`); }
  } },
    el("h3", {}, "Add someone"),
    field("Name", name),
    field("Email", email, "The one they'll sign in with"),
    el("label", { class: "tick" }, admin, " They can add and remove people too"),
    el("label", { class: "tick" }, readOnly, " Read only: they can see everything but change nothing (for a helper login, like Claude's)"),
    el("button", { type: "submit", class: "primary" }, "Add to the band list"));
}

function downloadContacts() {
  saveCsv(`sir-contacts-${today()}.csv`, [
    ["Name", c => c.name], ["Type", c => label(TYPES, c.type)], ["Venue or nights", c => c.venue],
    ["Contact by", c => methodOf(c.method)?.label || ""], ["Handle, email or number", c => c.handle],
    ["Looked after by", c => nameOf(c.owner)], ["First contacted", c => c.firstContacted], ["Status", c => label(STATUSES, c.status)],
    ["Next step", c => c.nextAction], ["Notes", c => c.notes],
    ["Last logged", c => { const l = lastLog(c); return l ? l.at.slice(0, 10) : ""; }], ["Last log note", c => lastLog(c)?.text || ""]
  ], [...S.contacts].sort(byName));
}

function downloadGigs() {
  saveCsv(`sir-gigs-${today()}.csv`, [
    ["Date", g => g.date], ["Venue", g => g.venue], ["Night or event", g => g.night], ["Status", g => GIG_LABELS[gigState(g)]],
    ...TIMES.map(([k, l]) => [l, g => g[k]]), ["Fee", g => g.fee],
    ["Who's involved", g => linkedTo(g).map(c => c.name).join("; ")], ["Notes", g => g.notes]
  ], [...S.gigs].sort(byGigDate));
}

// A spreadsheet file: a row of headings, then a row for each thing
function saveCsv(file, cols, things) {
  const cell = v => { const s = String(v ?? ""); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rows = [cols.map(c => c[0]), ...things.map(x => cols.map(([, f]) => f(x)))];
  const blob = new Blob(["﻿" + rows.map(r => r.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = el("a", { href: URL.createObjectURL(blob), download: file });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const lastLog = c => (c.log || []).reduce((a, b) => (!a || b.at > a.at ? b : a), null);

/* ---------- The sheet that slides up: a contact, logging, adding and editing ---------- */

function openSheet(title, body, kind, id) {
  S.sheet = { kind, id };
  $("sheet-title").textContent = title;
  $("sheet-body").replaceChildren(body);
  const sheet = $("sheet");
  if (sheet.hidden) {
    sheet.hidden = false;
    document.body.classList.add("sheet-open");
    if (!history.state?.sheet) history.pushState({ sheet: true }, "");
  }
  $("sheet-body").scrollTop = 0;
  const first = body.querySelector("[autofocus]");
  (first || $("sheet-close")).focus({ preventScroll: true });
}

function closeSheet(fromBack) {
  const sheet = $("sheet");
  if (sheet.hidden) return;
  sheet.hidden = true;
  document.body.classList.remove("sheet-open");
  S.sheet = null;
  if (!fromBack && history.state?.sheet) history.back();
}
$("sheet-close").addEventListener("click", () => closeSheet());
$("sheet").addEventListener("click", ev => { if (ev.target === $("sheet")) closeSheet(); });
document.addEventListener("keydown", ev => { if (ev.key === "Escape") closeSheet(); });
window.addEventListener("popstate", () => closeSheet(true)); // the phone's back button

/* ---------- A link to one contact (from the Home Screen widget): …/sir-crm/#contact=<id> ---------- */
// The address drops the link straight away, so a reload or the back button doesn't open it again.
// The contact opens as soon as the contacts have loaded (at once if they already have).
function takeLink() {
  const m = /^#contact=([A-Za-z0-9_-]{1,64})$/.exec(location.hash);
  if (!m) return;
  history.replaceState(history.state, "", location.pathname + location.search);
  S.linked = m[1];
  openLinked();
}
function openLinked() {
  if (!S.linked || !S.contactsLoaded) return;
  const id = S.linked;
  S.linked = null;
  if (contact(id)) showContact(id);
  else toast("That contact isn't in the CRM any more.");
}
window.addEventListener("hashchange", () => safely("Opening the linked contact", takeLink));
takeLink();

function showContact(id, refreshing) {
  const c = contact(id);
  if (!c) { if (refreshing) { closeSheet(); toast("That contact's been deleted."); } return; }
  if (refreshing && S.sheet?.kind !== "contact") return;
  const m = methodOf(c.method);
  const reach = c.handle && m?.link
    ? el("a", { class: "reach", href: m.link(c.handle.trim()), target: "_blank", rel: "noopener" }, el("span", {}, m.verb), el("span", { class: "reach-handle" }, c.handle))
    : c.handle || m ? el("p", { class: "reach plain" }, el("span", {}, m?.label || "Contact"), el("span", { class: "reach-handle" }, c.handle || "")) : null;
  const n = c.nextAction ? daysUntil(c.nextAction) : null;
  const entries = [...(c.log || [])].sort((a, b) => (a.at < b.at ? 1 : -1));
  const theirGigs = S.gigs.filter(g => (g.contacts || []).includes(c.id)).sort(byGigDate);
  const body = el("div", { class: "detail" },
    el("p", { class: "d-kind" }, el("span", {}, label(TYPES, c.type)), c.venue ? el("span", {}, c.venue) : null),
    reach,
    el("dl", { class: "facts" },
      el("div", {}, el("dt", {}, "Status"), el("dd", {}, statusTag(c.status))),
      el("div", {}, el("dt", {}, "Next step"), el("dd", { class: n !== null && n < 0 && chasing(c) ? "late" : null },
        c.nextAction ? `${nice(c.nextAction)}${chasing(c) ? ` (${fromNow(c.nextAction)})` : ""}` : "No date set")),
      el("div", {}, el("dt", {}, "First contacted"), el("dd", {}, c.firstContacted ? niceYear(c.firstContacted) : "Not yet")),
      el("div", {}, el("dt", {}, "Looked after by"), el("dd", {}, nameOf(c.owner)))),
    el("div", { class: "actions" },
      el("button", { type: "button", class: "primary", onclick: () => openLog(c.id) }, "Log contact"),
      el("button", { type: "button", onclick: () => openForm(c.id) }, "Edit")),
    S.gigsError ? null : [
      el("h3", {}, "Gigs"),
      theirGigs.length ? el("ul", { class: "gig-list" }, theirGigs.map(gigRow)) : null,
      el("button", { type: "button", class: "small add-gig", onclick: () => openGigForm(null, { contact: c.id }) }, "Add a gig")],
    c.notes ? [el("h3", {}, "Notes"), el("p", { class: "notes" }, c.notes)] : null,
    el("h3", {}, "History"),
    entries.length ? el("ul", { class: "history" }, entries.map(h => el("li", {},
      el("span", { class: "h-when" }, `${nameOf(h.by)}, ${new Date(h.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}${h.how ? `, ${methodOf(h.how)?.label || h.how}` : ""}`),
      h.text ? el("span", { class: "h-text" }, h.text) : null,
      h.status ? el("span", { class: "h-status" }, "Marked ", statusTag(h.status)) : null))) : el("p", { class: "aside" }, "Nothing logged yet."));
  if (refreshing) {
    $("sheet-title").textContent = c.name;
    $("sheet-body").replaceChildren(body);
  } else openSheet(c.name, body, "contact", c.id);
}

// The quick one: they've just been in touch with someone. How, what happened, and what next.
function openLog(id) {
  const c = contact(id);
  if (!c) return;
  const startStatus = c.status === "new" ? "contacted" : c.status;
  // (someone already booked is being asked about more gigs, so suggest checking back in a fortnight)
  const wasBooked = c.status === "booked";
  const defaultNext = s => (s === "contacted" ? "1w" : s === "followup" ? "3d" : s === "booked" && wasBooked ? "2w" : "none");
  let nextTouched = false;
  const how = choice("How", METHODS.map(m => ({ id: m.id, label: m.label })), c.method || "");
  const what = el("textarea", { rows: "2", maxlength: "500", placeholder: "Sent our EP and asked about a Friday in February" });
  const date = el("input", { type: "date", hidden: true, "aria-label": "Date of the next step", min: today() });
  const next = choice("Next step", NEXT, defaultNext(startStatus), v => { nextTouched = true; date.hidden = v !== "pick"; if (v === "pick" && !date.value) date.value = addDays(today(), 7); });
  const status = choice("Where it's at", STATUSES.filter(s => s.id !== "new"), startStatus, v => { if (!nextTouched) next.pick(defaultNext(v)); });
  const form = el("form", { class: "stack log-form", onsubmit: ev => {
    ev.preventDefault();
    const s = status.value() || startStatus, choiceNext = next.value();
    const nextAction = choiceNext === "pick" ? date.value : choiceNext === "none" || !choiceNext ? "" : addDays(today(), NEXT.find(x => x.id === choiceNext).days);
    const entry = { at: new Date().toISOString(), by: S.user.email, how: how.value(), text: what.value.trim(), status: s !== c.status ? s : "" };
    const changes = { status: s, nextAction };
    if (!c.firstContacted) changes.firstContacted = today();
    B.logContact(c.id, entry, changes, S.user.email);
    Object.assign(c, changes, { log: [...(c.log || []), entry] });
    current?.update();
    updateBadge();
    toast(`Logged. ${nextAction ? `Next step ${fromNow(nextAction)}.` : s === "booked" ? "Booked!" : "No next step set."}`);
    showContact(c.id);
  } },
    group("How", how),
    field("What happened", what, "Optional"),
    group("Where it's at", status),
    group("Next step", el("div", {}, next, date)),
    el("button", { type: "submit", class: "primary wide" }, "Log it"));
  openSheet(`Log contact with ${c.name}`, form, "log", c.id);
}

// Adding someone new (id null), or changing a contact
function openForm(id) {
  const c = id ? contact(id) : null;
  if (id && !c) return;
  const v = c || { name: "", type: "", venue: "", method: "", handle: "", owner: S.me.email, status: "new", firstContacted: "", nextAction: "", notes: "" };
  const name = el("input", { type: "text", value: v.name, maxlength: "120", required: true, autocomplete: "off", autocapitalize: "words", autofocus: true });
  const type = choice("Type", TYPES, v.type);
  const venue = el("input", { type: "text", value: v.venue || "", maxlength: "200", autocomplete: "off", placeholder: "The Waterfront, or Riff Night (last Friday of the month)" });
  const handle = el("input", { type: "text", value: v.handle || "", maxlength: "200", autocomplete: "off", autocapitalize: "off", spellcheck: "false" });
  const hint = () => { handle.placeholder = methodOf(method.value())?.hint || "How to reach them"; };
  const method = choice("Contact by", METHODS.map(m => ({ id: m.id, label: m.label })), v.method || "", hint);
  hint();
  const owners = S.members.filter(m => !m.readOnly); // (a read-only login can't look after anything)
  if (v.owner && !owners.some(m => m.email === v.owner)) owners.push({ email: v.owner, name: v.owner });
  const owner = el("select", {}, owners.map(m => el("option", { value: m.email }, m.email === S.me.email ? `${m.name} (you)` : m.name)), el("option", { value: "" }, "Nobody yet"));
  owner.value = v.owner || "";
  const first = el("input", { type: "date", value: v.firstContacted || "", max: today() });
  const date = el("input", { type: "date", value: v.nextAction || "", "aria-label": "Date of the next step" });
  const quick = choice("Next step", NEXT.filter(x => x.id !== "pick" && x.id !== "none").concat([{ id: "none", label: "No date" }]), "", pick => {
    date.value = pick === "none" ? "" : addDays(today(), NEXT.find(x => x.id === pick).days);
  });
  date.addEventListener("input", () => quick.pick(""));
  let nextTouched = !!v.nextAction;
  quick.addEventListener("click", () => { nextTouched = true; });
  date.addEventListener("input", () => { nextTouched = true; });
  const status = choice("Status", STATUSES, v.status || "new", s => {
    if (s !== "new" && !first.value) first.value = today();
    if (!nextTouched && s === "contacted") { date.value = addDays(today(), 7); quick.pick("1w"); }
    if (!nextTouched && s === "followup") { date.value = addDays(today(), 3); quick.pick("3d"); }
  });
  const notes = el("textarea", { rows: "4", maxlength: "5000", placeholder: "Who to ask for, what nights they put on, the kind of bands they book" });
  notes.value = v.notes || "";
  const problem = el("p", { class: "problem", role: "alert", hidden: true });
  const form = el("form", { class: "stack contact-form", novalidate: true, onsubmit: ev => {
    ev.preventDefault();
    const data = {
      name: name.value.trim(), type: type.value(), venue: venue.value.trim(), method: method.value(), handle: handle.value.trim(),
      owner: owner.value, status: status.value() || "new", firstContacted: first.value, nextAction: date.value, notes: notes.value.trim()
    };
    const missing = !data.name ? "Give them a name." : !data.type ? "Pick promoter, venue or band." : "";
    if (missing) {
      problem.textContent = missing;
      problem.hidden = false;
      if (!data.name) name.focus(); else type.querySelector("button").focus();
      return;
    }
    if (!c) {
      const fresh = { ...data, log: [{ at: new Date().toISOString(), by: S.user.email, how: "", text: "Added to the list", status: data.status !== "new" ? data.status : "" }] };
      const newId = B.addContact(fresh, S.user.email);
      if (!contact(newId)) S.contacts.push({ ...fresh, id: newId, saving: true });
      toast(`${data.name} added.`);
      showContact(newId);
      current?.update();
      return;
    }
    const changes = Object.fromEntries(Object.entries(data).filter(([k, val]) => (c[k] || "") !== val));
    if (!Object.keys(changes).length) { showContact(c.id); return; }
    if (changes.status) {
      const entry = { at: new Date().toISOString(), by: S.user.email, how: "", text: "", status: changes.status };
      B.logContact(c.id, entry, changes, S.user.email);
      c.log = [...(c.log || []), entry];
    } else B.updateContact(c.id, changes, S.user.email);
    Object.assign(c, changes);
    current?.update();
    updateBadge();
    toast("Saved.");
    showContact(c.id);
  } },
    field("Name", name),
    group("Type", type),
    field("Venue or nights they run", venue),
    group("Contact by", el("div", {}, method, handle)),
    field("Looked after by", owner),
    group("Status", status),
    field("First contacted", first),
    group("Next step", el("div", {}, quick, date)),
    field("Notes", notes),
    problem,
    el("button", { type: "submit", class: "primary wide" }, c ? "Save changes" : "Add contact"),
    c ? el("button", { type: "button", class: "danger wide", onclick: ev => askFirst(ev.currentTarget,
      `Delete ${c.name} and everything logged about them? This can't be undone.`, "Yes, delete", () => {
        B.deleteContact(c.id);
        closeSheet();
        toast(`${c.name} deleted.`);
      }) }, "Delete contact") : null);
  openSheet(c ? `Edit ${c.name}` : "Add a contact", form, "form", id);
}

/* ---------- A gig, and adding or changing one ---------- */

function showGig(id, refreshing) {
  const g = gig(id);
  if (!g) { if (refreshing) { closeSheet(); toast("That gig's been deleted."); } return; }
  if (refreshing && S.sheet?.kind !== "gig") return;
  const linked = linkedTo(g);
  const facts = [["Night or event", g.venue ? g.night : ""], ...TIMES.map(([k, l]) => [l, g[k]]), ["Fee", g.fee]].filter(([, v]) => v);
  const body = el("div", { class: "detail" },
    el("p", { class: "g-when" }, g.date ? [el("span", {}, longDate(g.date)), el("span", { class: "g-from" }, gigFromNow(g.date))] : el("span", {}, "No date yet")),
    el("p", { class: "g-state" }, gigTag(g)),
    facts.length ? el("dl", { class: "facts" }, facts.map(([k, v]) => el("div", {}, el("dt", {}, k), el("dd", {}, v)))) : null,
    el("button", { type: "button", class: "wide", onclick: () => openGigForm(g.id) }, "Edit gig"),
    el("h3", {}, "Who's involved"),
    linked.length
      ? el("ul", { class: "list" }, linked.map(c => el("li", {}, el("button", { type: "button", class: "row", onclick: () => showContact(c.id) },
        el("span", { class: "row-main" }, el("span", { class: "row-name" }, c.name),
          el("span", { class: "row-sub" }, el("span", {}, label(TYPES, c.type)), c.venue ? el("span", {}, c.venue) : null)),
        el("span", { class: "row-side" }, statusTag(c.status))))))
      : el("p", { class: "aside" }, "Nobody linked yet. Edit the gig to add the promoter, the venue or the other bands."),
    g.notes ? [el("h3", {}, "Notes"), el("p", { class: "notes" }, g.notes)] : null);
  if (refreshing) {
    $("sheet-title").textContent = gigName(g);
    $("sheet-body").replaceChildren(body);
  } else openSheet(gigName(g), body, "gig", g.id);
}

// Adding a gig (id null; preset can give it a date, or the contact it's with), or changing one
function openGigForm(id, preset = {}) {
  const g = id ? gig(id) : null;
  if (id && !g) return;
  const from = preset.contact ? contact(preset.contact) : null;
  const v = g || { date: preset.date || "", venue: "", night: "", status: "confirmed", contacts: from ? [from.id] : [], loadIn: "", doors: "", onStage: "", fee: "", notes: "" };
  if (!g && from?.type === "venue") v.venue = from.name;
  if (!g && from?.type === "promoter") v.night = from.venue || "";
  const ids = (v.contacts || []).filter(x => !S.contactsLoaded || contact(x));
  const date = el("input", { type: "date", value: v.date });
  const venue = el("input", { type: "text", value: v.venue || "", maxlength: "120", autocomplete: "off", autocapitalize: "words", list: "venue-names", placeholder: "The Waterfront, Norwich" });
  const venueNames = [...new Set([...S.contacts.filter(c => c.type === "venue").map(c => c.name), ...S.gigs.map(x => x.venue).filter(Boolean)])].sort();
  const night = el("input", { type: "text", value: v.night || "", maxlength: "120", autocomplete: "off", autocapitalize: "words", placeholder: "Riff Night, or an all-dayer" });
  const times = TIMES.map(([k, l]) => [k, l, el("input", { type: "time", value: v[k] || "" })]);
  const fee = el("input", { type: "text", value: v.fee || "", maxlength: "80", autocomplete: "off", placeholder: "£50, a door split, or free" });
  const notes = el("textarea", { rows: "3", maxlength: "5000", placeholder: "Who else is on, how long a set, where to park" });
  notes.value = v.notes || "";

  // New gigs can mark whoever booked them as booked, so they drop off the follow-ups
  const book = el("input", { type: "checkbox" });
  const bookText = el("span");
  const bookLine = el("label", { class: "tick" }, book, bookText);
  let bookTouched = false;
  book.addEventListener("change", () => { bookTouched = true; });
  const toBook = () => (g ? [] : ids.map(contact).filter(c => c && ACTIVE.has(c.status)));
  const drawBook = () => {
    const open = toBook();
    bookLine.hidden = !open.length;
    bookText.textContent = `Mark ${listOf(open.map(c => c.name))} as booked`;
    if (!bookTouched) book.checked = status.value() === "confirmed";
  };
  const status = choice("Status", GIG_STATUSES, v.status || "confirmed", drawBook);
  const picker = contactPicker(ids, added => {
    if (added?.type === "venue" && !venue.value.trim()) venue.value = added.name;
    if (added?.type === "promoter" && added.venue && !night.value.trim()) night.value = added.venue;
    drawBook();
  });
  drawBook();

  const problem = el("p", { class: "problem", role: "alert", hidden: true });
  const form = el("form", { class: "stack gig-form", novalidate: true, onsubmit: ev => {
    ev.preventDefault();
    const data = { date: date.value, venue: venue.value.trim(), night: night.value.trim(), status: status.value() || "confirmed", contacts: [...ids], fee: fee.value.trim(), notes: notes.value.trim() };
    for (const [k, , input] of times) data[k] = input.value;
    if (data.date && !/^\d{4}-\d{2}-\d{2}$/.test(data.date)) {
      problem.textContent = "That date doesn't look right. Pick it again, or leave it empty.";
      problem.hidden = false;
      date.focus();
      return;
    }
    if (data.date && S.view === "gigs" && S.gigView === "calendar") { S.calMonth = data.date.slice(0, 7); S.calDay = data.date; } // (show where it went)
    if (!g) {
      const booking = book.checked ? toBook() : [];
      const newId = B.addGig(data, S.user.email);
      if (!gig(newId)) S.gigs.push({ ...data, id: newId, saving: true });
      const at = data.venue ? ` at ${data.venue}` : "";
      for (const c of booking) {
        const entry = { at: new Date().toISOString(), by: S.user.email, how: "", text: data.date ? `Gig on ${nice(data.date)}${at}` : `Gig${at}, no date yet`, status: "booked" };
        const changes = { status: "booked" }; // (any follow-up already planned stays: there may be more gigs to get)
        if (!c.firstContacted) changes.firstContacted = today();
        B.logContact(c.id, entry, changes, S.user.email);
        Object.assign(c, changes, { log: [...(c.log || []), entry] });
      }
      toast(booking.length ? `Gig added, and ${listOf(booking.map(c => c.name))} marked as booked.` : "Gig added.");
      showGig(newId);
      current?.update();
      updateBadge();
      return;
    }
    const same = (k, val) => JSON.stringify(g[k] ?? (k === "contacts" ? [] : "")) === JSON.stringify(val);
    const changes = Object.fromEntries(Object.entries(data).filter(([k, val]) => !same(k, val)));
    if (!Object.keys(changes).length) return showGig(g.id);
    B.updateGig(g.id, changes, S.user.email);
    Object.assign(g, changes);
    current?.update();
    toast("Saved.");
    showGig(g.id);
  } },
    field("Date", date, "Leave it empty if there's no date yet"),
    group("Status", status),
    field("Venue", venue),
    el("datalist", { id: "venue-names" }, venueNames.map(n => el("option", { value: n }))),
    field("Night or event", night, "Optional"),
    group("Who's involved", picker),
    bookLine,
    el("div", { class: "times" }, times.map(([, l, input]) => field(l, input))),
    field("Fee", fee, "Optional"),
    field("Notes", notes),
    problem,
    el("button", { type: "submit", class: "primary wide" }, g ? "Save changes" : "Add gig"),
    g ? el("button", { type: "button", class: "danger wide", onclick: ev => askFirst(ev.currentTarget,
      `Delete the gig at ${gigName(g)}${g.date ? ` on ${nice(g.date)}` : ""}? This can't be undone.`, "Yes, delete", () => {
        B.deleteGig(g.id);
        S.gigs = S.gigs.filter(x => x.id !== g.id);
        closeSheet();
        current?.update();
        toast("Gig deleted.");
      }) }, "Delete gig") : null);
  openSheet(g ? `Edit ${gigName(g)}` : from ? `Add a gig with ${from.name}` : "Add a gig", form, "gigform", id);
}

// Who a gig's with: the ones picked so far, and a search to add more. ids is changed in place.
function contactPicker(ids, onChange) {
  const chosen = el("ul", { class: "picked" });
  const search = el("input", { type: "search", placeholder: "Find a promoter, venue or band", "aria-label": "Find a contact to add", autocomplete: "off" });
  const note = el("p", { class: "field-note" });
  const found = el("ul", { class: "pick-list" });
  const draw = () => {
    chosen.replaceChildren(...ids.map(contact).filter(Boolean).map(c => el("li", {},
      el("span", { class: "picked-name" }, c.name, el("span", { class: "picked-type" }, label(TYPES, c.type))),
      el("button", { type: "button", class: "unpick", "aria-label": `Take ${c.name} off this gig`, onclick: () => {
        const at = ids.indexOf(c.id);
        ids.splice(at, 1);
        draw();
        onChange(null);
        const left = chosen.querySelectorAll(".unpick"); // (keep a keyboard on the chips, if there are any left)
        left[Math.min(at, left.length - 1)]?.focus();
      } }, "×"))));
    chosen.hidden = !ids.length;
    const q = search.value.trim().toLowerCase();
    const pool = S.contacts.filter(c => !ids.includes(c.id));
    // Typing: whoever matches. Not typing: the ones marked booked, most likely to be playing it
    const shown = q
      ? pool.filter(c => [c.name, c.venue].some(x => (x || "").toLowerCase().includes(q))).sort(byName).slice(0, 8)
      : pool.filter(c => c.status === "booked").sort(byName).slice(0, 5);
    note.textContent = q ? (shown.length ? "" : "No contacts match that.") : shown.length ? "Booked lately" : "";
    note.hidden = !note.textContent;
    found.replaceChildren(...shown.map(c => el("li", {}, el("button", { type: "button", class: "pick", onclick: () => {
      ids.push(c.id);
      search.value = "";
      draw();
      onChange(c);
    } }, el("span", { class: "pick-plus", "aria-hidden": "true" }, "+"), el("span", { class: "pick-name" }, c.name), el("span", { class: "picked-type" }, label(TYPES, c.type))))));
  };
  search.addEventListener("input", draw);
  draw();
  return el("div", { class: "picker" }, chosen, search, note, found);
}

start();
