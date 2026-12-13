// Everything that talks to Firebase is in this file: signing in, and the shared database.
// The rest of the app only uses the functions exported here.
//
// The database (Cloud Firestore) has three collections:
//   members/<email>   someone in the band: { name, email, admin, added, addedBy }
//   contacts/<id>     a promoter, venue or band: { name, type, venue, method, handle, owner,
//                     firstContacted, status, nextAction, notes, log: [...], created, createdBy,
//                     updated, updatedBy }  (dates are "YYYY-MM-DD"; owner is a member's email)
//   gigs/<id>         a gig: { date, venue, night, status, contacts: [contact ids], loadIn, doors,
//                     onStage, fee, notes, created, createdBy, updated, updatedBy }
//                     (times are "HH:MM"; status is pencilled, confirmed or cancelled; a gig with
//                     no date yet is stored as 9999-12-31, see NO_DATE below)
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  sendEmailVerification, sendPasswordResetEmail, signOut as firebaseSignOut
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, memoryLocalCache,
  collection, doc, onSnapshot, setDoc, updateDoc, deleteDoc, serverTimestamp, arrayUnion
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";
import { firebaseConfig } from "./config.js";

// Has config.js been filled in yet?
export const configured = !!firebaseConfig.apiKey && !firebaseConfig.apiKey.startsWith("PASTE") && !!firebaseConfig.projectId;

let auth = null, db = null;
// "Start fresh" (offered if the app is stuck loading): forget the copy kept on this phone, then
// load everything again. Returns false if the copy couldn't be cleared (another tab has it open).
const FRESH = "sir-start-fresh";
export function startFresh() {
  try { localStorage.setItem(FRESH, "1"); } catch { /* private browsing: a reload is all we can do */ }
  location.reload();
}
async function forgetSavedCopy() {
  try { if (!localStorage.getItem(FRESH)) return true; localStorage.removeItem(FRESH); } catch { return true; }
  return new Promise(done => {
    const q = indexedDB.deleteDatabase(`firestore/[DEFAULT]/${firebaseConfig.projectId}/main`);
    q.onsuccess = () => done(true);
    q.onerror = q.onblocked = () => done(false);
  });
}

if (configured) {
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  const cleared = await forgetSavedCopy();
  // Keep a copy of everything on the phone, so it opens quickly and changes made with no signal
  // are saved and sent when it's back (browsers that won't allow that, or a fresh start that
  // couldn't clear the old copy, just keep it in memory this time)
  try {
    db = initializeFirestore(app, { localCache: cleared ? persistentLocalCache({ tabManager: persistentMultipleTabManager() }) : memoryLocalCache() });
  } catch {
    db = initializeFirestore(app, { localCache: memoryLocalCache() });
  }
}

/* ---------- Signing in ---------- */

const person = u => (u ? { email: (u.email || "").toLowerCase(), verified: !!u.emailVerified } : null);

// cb(null) when signed out, or cb({ email, verified })
export function watchUser(cb) {
  return onAuthStateChanged(auth, u => cb(person(u)));
}

export async function signIn(email, password) {
  await signInWithEmailAndPassword(auth, email.trim(), password);
}

// Make an account, then email a link to confirm the address really is theirs
export async function signUp(email, password) {
  const { user } = await createUserWithEmailAndPassword(auth, email.trim(), password);
  await sendEmailVerification(user);
}

export async function sendCheckAgain() {
  if (auth.currentUser) await sendEmailVerification(auth.currentUser);
}

// After they've clicked the link in the email: fetch their account again, and a new sign-in
// pass that says the email's confirmed (the database rules check it)
export async function checkConfirmed() {
  const u = auth.currentUser;
  if (!u) return null;
  await u.reload();
  await auth.currentUser.getIdToken(true);
  return person(auth.currentUser);
}

export const resetPassword = email => sendPasswordResetEmail(auth, email.trim());
export const signOut = () => firebaseSignOut(auth);

/* ---------- The band list ---------- */

// next(list) whenever it changes; fail(error) if they're not allowed to see it
export function watchMembers(next, fail) {
  return onSnapshot(collection(db, "members"), snap => next(snap.docs.map(d => ({ ...d.data(), email: d.id }))), fail);
}

export function saveMember(email, data, by) {
  const id = email.trim().toLowerCase();
  return setDoc(doc(db, "members", id), { ...data, email: id, added: serverTimestamp(), addedBy: by }, { merge: true });
}

// Change something about someone already on the band list (like hiding them from the follow-ups)
export const updateMember = (email, changes) => updateDoc(doc(db, "members", email), changes);

export const removeMember = email => deleteDoc(doc(db, "members", email));

/* ---------- Contacts ---------- */

let writeFailed = () => {};
// Changes are saved on the phone straight away and sent in the background, so the app doesn't wait
// for them. If the database turns one down, this hears about it.
export function onWriteError(fn) { writeFailed = fn; }
const send = promise => { promise.catch(e => writeFailed(e)); };

// next(contacts, { offline, saving }) whenever anything changes
export function watchContacts(next, fail) {
  return onSnapshot(collection(db, "contacts"), { includeMetadataChanges: true }, snap => {
    const list = snap.docs.map(d => ({ ...d.data(), id: d.id, saving: d.metadata.hasPendingWrites }));
    next(list, { offline: snap.metadata.fromCache, saving: snap.metadata.hasPendingWrites });
  }, fail);
}

export function addContact(data, by) {
  const ref = doc(collection(db, "contacts")); // (the id's made here, so this works with no signal too)
  send(setDoc(ref, { ...data, created: serverTimestamp(), createdBy: by, updated: serverTimestamp(), updatedBy: by }));
  return ref.id;
}

export function updateContact(id, changes, by) {
  send(updateDoc(doc(db, "contacts", id), { ...changes, updated: serverTimestamp(), updatedBy: by }));
}

// Add an entry to a contact's history (and change anything else at the same time)
export function logContact(id, entry, changes, by) {
  send(updateDoc(doc(db, "contacts", id), { ...changes, log: arrayUnion(entry), updated: serverTimestamp(), updatedBy: by }));
}

export function deleteContact(id) {
  send(deleteDoc(doc(db, "contacts", id)));
}

/* ---------- Gigs ---------- */

// The database rules want every gig to have a date, so a gig with no date yet is saved with this
// one, and turned back into "" (no date) when it's read. The rest of the app only ever sees "".
const NO_DATE = "9999-12-31";
const fromDb = g => (g.date === NO_DATE ? { ...g, date: "" } : g);
const toDb = data => ("date" in data && !data.date ? { ...data, date: NO_DATE } : data);

// next(gigs, { offline, saving }) whenever anything changes
export function watchGigs(next, fail) {
  return onSnapshot(collection(db, "gigs"), { includeMetadataChanges: true }, snap => {
    const list = snap.docs.map(d => fromDb({ ...d.data(), id: d.id, saving: d.metadata.hasPendingWrites }));
    next(list, { offline: snap.metadata.fromCache, saving: snap.metadata.hasPendingWrites });
  }, fail);
}

export function addGig(data, by) {
  const ref = doc(collection(db, "gigs"));
  send(setDoc(ref, { ...toDb(data), created: serverTimestamp(), createdBy: by, updated: serverTimestamp(), updatedBy: by }));
  return ref.id;
}

export function updateGig(id, changes, by) {
  send(updateDoc(doc(db, "gigs", id), { ...toDb(changes), updated: serverTimestamp(), updatedBy: by }));
}

export function deleteGig(id) {
  send(deleteDoc(doc(db, "gigs", id)));
}
