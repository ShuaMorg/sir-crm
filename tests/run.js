// SIR gig contacts: the whole app on phone-sized screens, with a stand-in for Firebase
// (fake-backend.js) in place of backend.js. Serve the app's folder on port 8777 first:
//   python3 -m http.server 8777        then        node tests/run.js
// Screenshots go in tests/shots. Set CHROME to use an installed Chrome instead of Playwright's.
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const BASE = "http://localhost:8777/";
const FAKE = fs.readFileSync(path.join(__dirname, "fake-backend.js"), "utf8");
const OUT = path.join(__dirname, "shots");
fs.mkdirSync(OUT, { recursive: true });
const errors = [], results = [];
const check = (n, ok, d = "") => { results.push(`${ok ? "PASS" : "FAIL"}  ${n}${d !== "" ? "  (" + d + ")" : ""}`); return ok; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };

let browser;
process.on("unhandledRejection", e => { console.log(results.join("\n")); console.log("STOPPED:", e.message.split("\n")[0]); console.log(errors.slice(0, 6).join("\n")); browser?.close(); process.exit(1); });
(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, headless: true });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, acceptDownloads: true });
  await ctx.route(/\/backend\.js(\?.*)?$/, r => r.fulfill({ body: FAKE, contentType: "application/javascript" }));
  const until = async (p, fn, arg, timeout = 6000) => { try { await p.waitForFunction(fn, arg, { timeout, polling: 100 }); return true; } catch { return false; } };
  const text = (p, sel) => p.locator(sel).first().innerText().catch(() => "");
  const toast = p => p.locator("#toast").innerText().catch(() => "");
  const shot = async (p, name) => { await p.evaluate(() => { document.getElementById("toast").hidden = true; }); await p.screenshot({ path: `${OUT}/${name}.png` }); };
  async function open(name) {
    const p = await ctx.newPage();
    p.on("console", m => { if (m.type() === "error" && !m.text().includes("test problem")) errors.push(`${name}: ${m.text()}`); }); // (test problem: the one raised on purpose)
    p.on("pageerror", e => errors.push(`${name}: ${e.message}`));
    p.on("dialog", d => { errors.push(`${name}: a browser pop-up appeared (${d.message()})`); d.dismiss(); });
    await p.goto(BASE);
    await p.waitForFunction(() => window.__fake);
    return p;
  }
  async function signUp(p, email) {
    await p.getByRole("button", { name: "Create your account" }).click();
    await p.getByLabel("Email").fill(email);
    await p.getByLabel("Password").fill("riffs4days");
    await p.getByRole("button", { name: "Create account" }).click();
  }
  const tab = (p, name) => p.locator("#tabs").getByRole("button", { name: name === "Follow-ups" ? /^Follow-ups/ : name, exact: name === "Follow-ups" ? undefined : true });
  const pick = (p, groupName, option) => p.locator(groupName === "Whose follow-ups" ? "#main" : "#sheet").getByRole("radiogroup", { name: groupName }).getByRole("radio", { name: option, exact: true }).click();

  // 1. Josh, setting it up
  const J = await open("Josh");
  await J.evaluate(() => window.__fake.reset());
  await J.reload();
  await J.waitForFunction(() => window.__fake);
  check("it opens on the sign-in screen", await until(J, () => document.querySelector(".gate h2")?.textContent === "Gig contacts"));
  check("the tabs are hidden until you're in", await J.locator("#tabs").isHidden());
  await shot(J, "01-sign-in");
  await J.getByLabel("Email").fill("josh@sir.test");
  await J.getByLabel("Password").fill("nope123");
  await J.getByRole("button", { name: "Sign in" }).click();
  check("a wrong password is explained", await until(J, () => /don't match/.test(document.querySelector(".problem")?.textContent || "")));
  await J.reload();
  await J.waitForFunction(() => window.__fake);
  await signUp(J, "Josh@SIR.test");
  check("after making an account you're asked to confirm the email", await until(J, () => document.querySelector(".gate h2")?.textContent === "Confirm your email"));
  check("the confirmation email was sent", (await J.evaluate(() => window.__fake.state().mail)).some(m => m.to === "josh@sir.test" && m.kind === "confirm"));
  await shot(J, "02-confirm");
  await J.getByRole("button", { name: "I've confirmed it" }).click();
  check("you can't skip confirming", await until(J, () => /Not confirmed yet/.test(document.querySelector("#toast").textContent)));
  await J.evaluate(() => window.__fake.verify("josh@sir.test"));
  await J.getByRole("button", { name: "I've confirmed it" }).click();
  check("the person setting it up is asked to start the band list", await until(J, () => document.querySelector(".gate h2")?.textContent === "Start the band list"));
  await J.getByLabel("Your name").fill("Josh");
  await J.getByRole("button", { name: "Start the band list" }).click();
  check("then they're in", await until(J, () => !document.querySelector("#tabs").hidden));
  check("on the band list, looking after it", (await J.evaluate(() => window.__fake.state().members["josh@sir.test"]))?.admin === true);
  check("an empty setlist says what to do", /No contacts yet/.test(await text(J, ".setlist")));
  await shot(J, "03-empty");

  // 2. The band list
  await tab(J, "Band").click();
  for (const [n, e] of [["Sam", "sam@sir.test"], ["Kate", "kate@sir.test"]]) {
    await J.locator("#main").getByLabel("Name").fill(n);
    await J.locator("#main").getByLabel("Email").fill(e);
    await J.getByRole("button", { name: "Add to the band list" }).click();
    await until(J, n => [...document.querySelectorAll(".m-name")].some(x => x.textContent.startsWith(n)), n);
  }
  check("Sam and Kate are on the band list", (await J.locator(".m-name").allInnerTexts()).join() === "Josh (you),Kate,Sam", (await J.locator(".m-name").allInnerTexts()).join());
  await shot(J, "04-band");

  // 3. Adding contacts, quickly
  await J.getByRole("button", { name: "Add a contact" }).click();
  check("the add form opens with the name ready to type", await until(J, () => document.activeElement?.closest(".contact-form") && document.activeElement.type === "text"));
  await J.getByRole("dialog").getByLabel("Name").fill("The Waterfront");
  await pick(J, "Type", "Venue");
  await J.getByRole("dialog").getByLabel("Venue or nights they run").fill("Waterfront Studio, Norwich");
  await pick(J, "Contact by", "Email");
  check("the box asks for what that method needs", (await J.locator(".contact-form input[placeholder='name@example.com']").count()) === 1);
  await J.locator(".contact-form input[placeholder='name@example.com']").fill("bookings@waterfront.test");
  await pick(J, "Status", "Contacted");
  check("marking it contacted fills in today's date", (await J.getByRole("dialog").getByLabel("First contacted").inputValue()) === day(0));
  check("and a follow-up in a week", (await J.locator(".contact-form input[aria-label='Date of the next step']").inputValue()) === day(7));
  await shot(J, "05-add-form");
  await J.getByRole("button", { name: "Add contact" }).click();
  check("the new contact opens", await until(J, () => document.querySelector("#sheet-title")?.textContent === "The Waterfront"));
  check("it's saved", await until(J, () => Object.values(window.__fake.state().contacts).some(c => c.name === "The Waterfront" && c.status === "contacted" && c.owner === "josh@sir.test")));
  const wf = Object.values((await J.evaluate(() => window.__fake.state())).contacts).find(c => c.name === "The Waterfront");
  check("with the dates", wf.firstContacted === day(0) && wf.nextAction === day(7), `${wf.firstContacted} ${wf.nextAction}`);
  check("the email address is a link to email them", (await J.locator(".reach").getAttribute("href")) === "mailto:bookings@waterfront.test");
  await shot(J, "06-contact");
  await J.getByRole("button", { name: "Close" }).click();

  const quickAdd = async (name, type, method, handle, extra) => {
    await J.getByRole("button", { name: "Add a contact" }).click();
    await J.getByRole("dialog").getByLabel("Name").fill(name);
    await pick(J, "Type", type);
    if (method) { await pick(J, "Contact by", method); await J.locator(".contact-form fieldset:nth-of-type(2) input").fill(handle); }
    if (extra) await extra();
    await J.getByRole("button", { name: "Add contact" }).click();
    await until(J, n => document.querySelector("#sheet-title")?.textContent === n, name);
    await J.getByRole("button", { name: "Close" }).click();
  };
  const t0 = Date.now();
  await quickAdd("Riff Night", "Promoter", "Instagram", "@riffnight");
  check("adding a contact takes a few taps", Date.now() - t0 < 4000, `${Date.now() - t0} ms in the test`);
  await quickAdd("Norwich Arts Centre", "Venue", "Website", "norwichartscentre.test/hire", async () => {
    await J.locator(".contact-form input[aria-label='Date of the next step']").fill(day(0));
  });
  await quickAdd("Grave Danger", "Band", "Facebook", "gravedangerband", async () => {
    await pick(J, "Status", "Follow up");
    await J.locator(".contact-form input[aria-label='Date of the next step']").fill(day(-2));
  });

  // 4. Follow-ups: the setlist
  await tab(J, "Follow-ups").click();
  await until(J, () => document.querySelectorAll(".set-item").length === 4);
  const heads = await J.locator(".set-head").allInnerTexts();
  check("sections: due, coming up, no date", heads.join("|") === "Due (2)|Coming up (1)|No date set (1)", heads.join("|"));
  const dueNames = await J.locator(".set").first().locator(".set-name").allInnerTexts();
  check("the late one first, then today's", dueNames.join() === "Grave Danger,Norwich Arts Centre", dueNames.join());
  check("it says how late", /2 days late/.test(await text(J, ".set .set-item")));
  check("the tab shows how many are due", (await J.locator('[data-view="due"]').getAttribute("data-badge")) === "2");
  await shot(J, "07-setlist");

  // 5. Logging a contact from the setlist
  await J.locator(".set-item", { hasText: "Norwich Arts Centre" }).getByRole("button", { name: "Log" }).click();
  check("the log form opens", await until(J, () => /Log contact with Norwich Arts Centre/.test(document.querySelector("#sheet-title").textContent)));
  check("it guesses how (their contact method)", (await J.getByRole("radiogroup", { name: "How" }).getAttribute("data-value")) === "website");
  check("and that they're now contacted, with a week to wait", (await J.getByRole("radiogroup", { name: "Where it's at" }).getAttribute("data-value")) === "contacted" && (await J.getByRole("radiogroup", { name: "Next step" }).getAttribute("data-value")) === "1w");
  await J.getByRole("dialog").getByLabel("What happened").fill("Filled in their hire form for a Friday in March");
  await pick(J, "Where it's at", "Follow up");
  check("choosing follow up suggests 3 days", (await J.getByRole("radiogroup", { name: "Next step" }).getAttribute("data-value")) === "3d");
  await shot(J, "08-log");
  await J.getByRole("button", { name: "Log it" }).click();
  check("logged, back on the contact", await until(J, () => document.querySelector("#sheet-title").textContent === "Norwich Arts Centre" && /Filled in their hire form/.test(document.querySelector(".history")?.textContent || "")));
  check("saved: status, dates and history", await until(J, d => { const c = Object.values(window.__fake.state().contacts).find(c => c.name === "Norwich Arts Centre"); return c.status === "followup" && c.nextAction === d.next && c.firstContacted === d.today && c.log.some(l => l.how === "website" && /hire form/.test(l.text)); }, { next: day(3), today: day(0) }));
  await J.getByRole("button", { name: "Close" }).click();
  check("it moves off the due list", await until(J, () => document.querySelectorAll(".set")[0]?.querySelectorAll(".set-item").length === 1));
  check("and the count goes down", (await J.locator('[data-view="due"]').getAttribute("data-badge")) === "1");

  // 6. Sam joins on his phone
  const Sm = await open("Sam");
  await signUp(Sm, "sam@sir.test");
  await until(Sm, () => document.querySelector(".gate h2")?.textContent === "Confirm your email");
  await Sm.evaluate(() => window.__fake.verify("sam@sir.test"));
  await Sm.getByRole("button", { name: "I've confirmed it" }).click();
  check("Sam's on the list, so he goes straight in", await until(Sm, () => !document.querySelector("#tabs").hidden));
  check("follow-ups start on everyone's", await until(Sm, () => document.querySelectorAll(".set-item").length === 4) && /Everyone's follow-ups/.test(await text(Sm, ".setlist-title")));
  await pick(Sm, "Whose follow-ups", "You");
  check("his own are empty (they're all Josh's)", await until(Sm, () => /Nothing due/.test(document.querySelector(".setlist")?.textContent || "")));
  await pick(Sm, "Whose follow-ups", "Josh");
  check("or just Josh's", /Josh's follow-ups/.test(await text(Sm, ".setlist-title")));
  await Sm.getByRole("button", { name: "Add a contact" }).click();
  await Sm.getByRole("dialog").getByLabel("Name").fill("Wolfpack Promotions");
  await pick(Sm, "Type", "Promoter");
  await Sm.getByRole("button", { name: "Add contact" }).click();
  await until(Sm, () => document.querySelector("#sheet-title")?.textContent === "Wolfpack Promotions");
  await tab(J, "Contacts").click();
  check("Josh sees Sam's new contact appear", await until(J, () => [...document.querySelectorAll(".row-name")].some(e => e.textContent === "Wolfpack Promotions")),
    JSON.stringify({ stored: Object.values((await J.evaluate(() => window.__fake.state())).contacts).map(c => c.name), samSheet: await text(Sm, "#sheet-title"), samToast: await toast(Sm), joshRows: await J.locator(".row-name").allInnerTexts() }));
  check("marked as Sam's", /Sam/.test(await J.locator(".row", { hasText: "Wolfpack" }).innerText()));
  check("Sam can't change the band list", await (async () => { await Sm.getByRole("button", { name: "Close" }).click(); await tab(Sm, "Band").click(); return (await Sm.locator(".add-member").count()) === 0 && /ask Josh/.test(await text(Sm, ".band")); })());

  // 7. Someone who isn't in the band
  const E = await open("Eve");
  await signUp(E, "eve@sir.test");
  await until(E, () => document.querySelector(".gate h2")?.textContent === "Confirm your email");
  await E.evaluate(() => window.__fake.verify("eve@sir.test"));
  await E.getByRole("button", { name: "I've confirmed it" }).click();
  check("someone not on the list is told to ask", await until(E, () => document.querySelector(".gate h2")?.textContent === "Nearly there"));
  check("and sees no contacts", (await E.locator(".row, .set-item").count()) === 0);
  await shot(E, "09-not-on-list");
  await tab(J, "Band").click();
  await J.locator("#main").getByLabel("Name").fill("Eve");
  await J.locator("#main").getByLabel("Email").fill("eve@sir.test");
  await J.getByRole("button", { name: "Add to the band list" }).click();
  await until(J, () => [...document.querySelectorAll(".m-name")].some(x => x.textContent === "Eve"));
  await E.getByRole("button", { name: "Check again" }).click();
  check("once added, Check again lets her in", await until(E, () => !document.querySelector("#tabs").hidden));
  await J.locator(".members li", { hasText: "eve@sir.test" }).getByRole("button", { name: "Remove" }).click();
  check("removing someone asks on the page first", /Take Eve off the band list/.test(await text(J, ".members .ask")));
  await J.getByRole("button", { name: "Yes, take them off" }).click();
  check("taken off the list, she's out again", await until(E, () => document.querySelector(".gate h2")?.textContent === "Nearly there"));

  // 8. Editing, booking, deleting
  await tab(J, "Contacts").click();
  await J.locator(".row", { hasText: "The Waterfront" }).click();
  await J.getByRole("button", { name: "Edit" }).click();
  await pick(J, "Status", "Booked");
  await J.getByRole("dialog").getByLabel("Notes").fill("Saturday 14 March, support slot. £50 and a rider.");
  await J.getByRole("button", { name: "Save changes" }).click();
  check("booked", await until(J, () => document.querySelector(".facts .status")?.textContent === "Booked"));
  check("the change is in the history", /Marked\s*Booked/.test(await text(J, ".history")));
  check("notes saved", await until(J, () => Object.values(window.__fake.state().contacts).find(c => c.name === "The Waterfront")?.notes.includes("support slot")));
  await J.getByRole("button", { name: "Close" }).click();
  await J.getByRole("radio", { name: /^Booked/ }).click();
  check("the Booked filter shows it", (await J.locator(".row-name").allInnerTexts()).join() === "The Waterfront");
  await J.getByRole("radio", { name: /^All/ }).click();
  await J.getByLabel("Search").fill("riff");
  check("search finds Riff Night", (await J.locator(".row-name").allInnerTexts()).join() === "Riff Night");
  await J.getByLabel("Search").fill("");
  await shot(J, "10-contacts");
  await J.locator(".row", { hasText: "Grave Danger" }).click();
  await J.getByRole("button", { name: "Edit" }).click();
  await J.getByRole("button", { name: "Delete contact" }).click();
  check("deleting asks on the page, not in a pop-up", /Delete Grave Danger and everything logged/.test(await text(J, ".gig-form .ask, form .ask")));
  await J.getByRole("button", { name: "Cancel" }).click();
  check("Cancel keeps them", await J.getByRole("button", { name: "Delete contact" }).isVisible() && Object.values(await J.evaluate(() => window.__fake.state().contacts)).some(c => c.name === "Grave Danger"));
  await J.getByRole("button", { name: "Delete contact" }).click();
  await J.getByRole("button", { name: "Yes, delete" }).click();
  check("deleted", await until(J, () => !Object.values(window.__fake.state().contacts).some(c => c.name === "Grave Danger")));
  check("and gone from Sam's phone", await until(Sm, () => true) && await (async () => { await tab(Sm, "Contacts").click(); return until(Sm, () => ![...document.querySelectorAll(".row-name")].some(e => e.textContent === "Grave Danger") && document.querySelectorAll(".row-name").length === 4); })());

  // 9. Gigs
  const monthOf = d => { const [y, m] = d.split("-").map(Number); return new Date(y, m - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" }); };
  const inSheet = (p, label) => p.getByRole("dialog").getByLabel(new RegExp(`^${label}`)); // (some labels end "Optional")
  const gigNames = p => p.locator("#main .gig-name").allInnerTexts();
  await tab(J, "Gigs").click();
  check("the gigs page starts empty, saying how to add one", await until(J, () => /No gigs yet/.test(document.querySelector("#main").textContent)));
  await tab(J, "Contacts").click();
  await J.locator(".row", { hasText: "The Waterfront" }).click();
  await J.getByRole("dialog").getByRole("button", { name: "Add a gig" }).click();
  check("adding a gig from a contact links them", await until(J, () => document.querySelector("#sheet-title").textContent === "Add a gig with The Waterfront")
    && (await J.locator(".picked-name").allInnerTexts()).join().startsWith("The Waterfront"));
  check("and, as they're a venue, fills in the venue", (await inSheet(J, "Venue").inputValue()) === "The Waterfront");
  await inSheet(J, "Date").fill(day(7));
  await inSheet(J, "Find a contact to add").fill("riff");
  await J.locator(".pick", { hasText: "Riff Night" }).click();
  check("searching links Riff Night too", (await J.locator(".picked-name").allInnerTexts()).some(t => t.startsWith("Riff Night")));
  check("and offers to mark Riff Night as booked", /Mark Riff Night as booked/.test(await text(J, ".gig-form .tick")) && await J.locator(".gig-form .tick input").isChecked());
  await inSheet(J, "On stage").fill("21:15");
  await inSheet(J, "Fee").fill("£50");
  await shot(J, "13-gig-form");
  await J.getByRole("button", { name: "Add gig" }).click();
  check("the new gig opens", await until(J, () => document.querySelector("#sheet-title").textContent === "The Waterfront" && !!document.querySelector(".g-when")));
  check("it's saved, with both linked", await until(J, () => Object.values(window.__fake.state().gigs).some(g => g.venue === "The Waterfront" && g.contacts.length === 2 && g.onStage === "21:15" && g.fee === "£50" && g.status === "confirmed" && g.date)));
  check("Riff Night's marked booked, and it's in their history", await until(J, () => { const c = Object.values(window.__fake.state().contacts).find(c => c.name === "Riff Night"); return c.status === "booked" && c.nextAction === "" && c.log.some(l => l.status === "booked" && /^Gig on/.test(l.text)); }));
  check("the gig shows who's involved", (await J.locator(".detail .row-name").allInnerTexts()).sort().join() === "Riff Night,The Waterfront");
  await shot(J, "14-gig");
  await J.locator(".detail .row", { hasText: "Riff Night" }).click();
  check("Riff Night's page lists the gig", await until(J, () => document.querySelector("#sheet-title").textContent === "Riff Night" && document.querySelectorAll(".detail .gig-row").length === 1));
  await J.getByRole("button", { name: "Close" }).click();

  // Booked, but still worth chasing for more gigs
  await tab(J, "Follow-ups").click();
  check("booked with nothing planned, Riff Night leaves the follow-ups", await until(J, () => document.querySelectorAll(".set-item").length > 0 && ![...document.querySelectorAll(".set-name")].some(e => e.textContent === "Riff Night")));
  await tab(J, "Contacts").click();
  await J.locator(".row", { hasText: "Riff Night" }).click();
  await J.getByRole("dialog").getByRole("button", { name: "Log contact" }).click();
  check("logging someone already booked suggests checking back in a fortnight", (await J.getByRole("radiogroup", { name: "Where it's at" }).getAttribute("data-value")) === "booked" && (await J.getByRole("radiogroup", { name: "Next step" }).getAttribute("data-value")) === "2w");
  await J.getByRole("dialog").getByLabel("What happened").fill("Asked about more dates in the new year");
  await J.getByRole("button", { name: "Log it" }).click();
  check("they stay booked, with the follow-up planned", await until(J, d => { const c = Object.values(window.__fake.state().contacts).find(c => c.name === "Riff Night"); return c.status === "booked" && c.nextAction === d; }, day(14)));
  await J.getByRole("button", { name: "Close" }).click();
  await tab(J, "Follow-ups").click();
  const niceDay = d => { const [y, m, dd] = d.split("-").map(Number); return new Date(y, m - 1, dd).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }); };
  check("and they're back on the follow-ups, showing their next gig", await until(J, g => [...document.querySelectorAll(".set-item")].some(li => li.querySelector(".set-name").textContent === "Riff Night" && li.textContent.includes(g)), `Gig ${niceDay(day(7))}`));
  await shot(J, "13b-booked-follow-up");

  const addGig = async (date, venue, extra) => {
    await J.locator("#main").getByRole("button", { name: "Add a gig" }).click();
    if (date) await inSheet(J, "Date").fill(date);
    await inSheet(J, "Venue").fill(venue);
    if (extra) await extra();
    await J.getByRole("button", { name: "Add gig" }).click();
  };
  await tab(J, "Gigs").click();
  await addGig("", "Brickmakers", async () => { await inSheet(J, "Night or event").fill("Riff Night"); });
  check("a gig can be added with no date yet", await until(J, () => document.querySelector("#sheet-title")?.textContent === "Brickmakers" && /No date yet/.test(document.querySelector(".g-when")?.textContent || "")));
  check("it's saved with a stand-in date the database rules accept", await until(J, () => Object.values(window.__fake.state().gigs).some(g => g.venue === "Brickmakers" && g.date === "9999-12-31")));
  await J.getByRole("button", { name: "Close" }).click();
  await addGig(day(40), "Norwich Arts Centre", async () => {
    await pick(J, "Status", "Pencilled in");
    await inSheet(J, "Night or event").fill("Grunge all-dayer");
  });
  await until(J, () => !!document.querySelector(".g-when"));
  await J.getByRole("button", { name: "Close" }).click();
  await addGig(day(-10), "The Owl Sanctuary");
  await until(J, () => !!document.querySelector(".g-when"));
  await J.getByRole("button", { name: "Close" }).click();
  check("the list shows what's coming up, soonest first, then no date yet", await until(J, () => document.querySelectorAll("#main .gig-row").length === 3) && (await gigNames(J)).join() === "The Waterfront,Norwich Arts Centre,Brickmakers", (await gigNames(J)).join());
  const months = [...new Set([monthOf(day(7)), monthOf(day(40))]), "No date yet"];
  check("under a heading for each month", (await J.locator(".month-head").allInnerTexts()).join() === months.join(), (await J.locator(".month-head").allInnerTexts()).join());
  check("the one with no date says TBC", (await J.locator("#main .gig-row", { hasText: "Brickmakers" }).locator(".stub").innerText()).trim() === "TBC");
  check("confirmed and pencilled in", (await J.locator("#main .gig-row .status").allInnerTexts()).join() === "Confirmed,Pencilled in,Confirmed");
  check("with the night, who else and when", /Riff Night/.test(await text(J, "#main .gig-row")) && /On stage 21:15/.test(await text(J, "#main .gig-row")) && /Grunge all-dayer/.test(await J.locator("#main .gig-row").nth(1).innerText()));
  await J.getByRole("button", { name: /Show past gigs \(1\)/ }).click();
  check("past gigs are tucked away, and show as played", (await J.locator("#main .gig-row.is-played .gig-name").allInnerTexts()).join() === "The Owl Sanctuary");
  await shot(J, "15-gig-list");

  const toMonth = async (p, d) => {
    for (let i = 0; i < 4 && (await text(p, ".cal-title")) !== monthOf(d); i++) await p.getByRole("button", { name: d > day(0) ? "Next month" : "Previous month" }).click();
  };
  await J.getByRole("radio", { name: "Calendar" }).click();
  check("the calendar opens on this month", await until(J, () => !!document.querySelector(".planner")) && (await text(J, ".cal-title")) === monthOf(day(0)));
  check("with today marked and picked", (await J.locator('.cal-day[aria-current="date"]').getAttribute("data-id")) === day(0) && (await J.locator('.cal-day[aria-pressed="true"]').getAttribute("data-id")) === day(0));
  await toMonth(J, day(7));
  check("the gig's day has a strip of tape on it", (await J.locator(`.cal-day[data-id="${day(7)}"] .cal-gig.is-confirmed`).count()) === 1);
  await J.locator(`.cal-day[data-id="${day(7)}"]`).click();
  check("tapping the day shows the gig", (await J.locator(".day-panel:not(.undated) .gig-name").allInnerTexts()).join() === "The Waterfront");
  check("its label says what's on, for screen readers", /The Waterfront, confirmed/.test(await J.locator(`.cal-day[data-id="${day(7)}"]`).getAttribute("aria-label")));
  check("gigs with no date yet are listed under the calendar", (await J.locator(".day-panel.undated .gig-name").allInnerTexts()).join() === "Brickmakers");
  await shot(J, "16-calendar");
  await toMonth(J, day(40));
  check("the pencilled one is there in its month", (await J.locator(`.cal-day[data-id="${day(40)}"] .cal-gig.is-pencilled`).count()) === 1);
  const emptyDay = `${day(40).slice(0, 7)}-${day(40).endsWith("-01") ? "02" : "01"}`;
  await J.locator(`.cal-day[data-id="${emptyDay}"]`).click();
  check("an empty day says so", /Nothing on/.test(await text(J, ".day-panel:not(.undated)")));
  await J.locator(".day-panel:not(.undated)").getByRole("button", { name: /^Add a gig on/ }).click();
  check("adding a gig from the calendar starts on that day", (await inSheet(J, "Date").inputValue()) === emptyDay);
  await J.getByRole("button", { name: "Close" }).click();
  await J.getByRole("button", { name: "Back to this month" }).click();
  check("and back to this month", (await text(J, ".cal-title")) === monthOf(day(0)));
  await J.reload();
  await J.waitForFunction(() => window.__fake);
  await until(J, () => !document.querySelector("#tabs").hidden);
  await tab(J, "Gigs").click();
  check("this phone remembers to show the calendar", await until(J, () => !!document.querySelector(".planner")));
  await J.getByRole("radio", { name: "List" }).click();

  await tab(Sm, "Gigs").click();
  check("Sam sees the gigs on his phone", await until(Sm, () => document.querySelectorAll("#main .gig-row").length === 3));
  await J.locator("#main .gig-row", { hasText: "Norwich Arts Centre" }).click();
  await J.getByRole("button", { name: "Edit gig" }).click();
  check("editing doesn't offer to mark anyone booked", await J.locator(".gig-form .tick").isHidden());
  await pick(J, "Status", "Cancelled");
  await J.getByRole("button", { name: "Save changes" }).click();
  check("cancelling it", await until(J, () => document.querySelector(".g-state .status")?.textContent === "Cancelled"));
  check("is saved", await until(J, () => Object.values(window.__fake.state().gigs).some(g => g.venue === "Norwich Arts Centre" && g.status === "cancelled")));
  check("and struck through on Sam's phone", await until(Sm, () => [...document.querySelectorAll(".gig-row.is-cancelled .gig-name")].some(e => e.textContent === "Norwich Arts Centre")));
  await J.getByRole("button", { name: "Close" }).click();
  await J.getByRole("button", { name: /Show past gigs/ }).click();
  await J.locator("#main .gig-row", { hasText: "The Owl Sanctuary" }).click();
  await J.getByRole("button", { name: "Edit gig" }).click();
  await J.getByRole("button", { name: "Delete gig" }).click();
  await J.getByRole("button", { name: "Yes, delete" }).click();
  check("deleting a gig", await until(J, () => !Object.values(window.__fake.state().gigs).some(g => g.venue === "The Owl Sanctuary")));
  check("takes it off the list", await until(J, () => ![...document.querySelectorAll("#main .gig-name")].some(e => e.textContent === "The Owl Sanctuary")));

  // 10. Database rules from before gigs
  await J.evaluate(() => window.__fake.oldRules(true));
  check("with the old rules, Josh is told how to update them", await until(J, () => /switched on yet/.test(document.querySelector("#main").textContent)) && /line 12/.test(await text(J, "#main")));
  check("and Sam to ask Josh", await until(Sm, () => /Ask Josh/.test(document.querySelector("#main").textContent)));
  check("contact pages stop offering gigs", await (async () => { await tab(J, "Contacts").click(); await J.locator(".row", { hasText: "Riff Night" }).click(); return (await J.getByRole("dialog").getByRole("button", { name: "Add a gig" }).count()) === 0; })());
  await J.getByRole("button", { name: "Close" }).click();
  await tab(J, "Gigs").click();
  await shot(J, "17-gigs-old-rules");
  await J.evaluate(() => window.__fake.oldRules(false));
  await J.locator("#main").getByRole("button", { name: "Try again" }).click();
  check("once they're updated, Try again brings the gigs back", await until(J, () => document.querySelectorAll("#main .gig-row").length === 3));

  // 11. The spreadsheets
  await tab(J, "Band").click();
  const [dl] = await Promise.all([J.waitForEvent("download"), J.getByRole("button", { name: "Download the contacts" }).click()]);
  const csv = fs.readFileSync(await dl.path(), "utf8");
  check("the spreadsheet has everyone, with headings", csv.split("\r\n").length === 5 && csv.includes("Name,Type,Venue or nights") && csv.includes('"Saturday 14 March, support slot. £50 and a rider."'), csv.split("\r\n")[0]);
  const [dl2] = await Promise.all([J.waitForEvent("download"), J.getByRole("button", { name: "Download the gigs" }).click()]);
  const gcsv = fs.readFileSync(await dl2.path(), "utf8").split("\r\n");
  check("and so does the gigs one", gcsv.length === 4 && gcsv[0] === "﻿Date,Venue,Night or event,Status,Load in,Doors,On stage,Fee,Who's involved,Notes" && gcsv[1] === `${day(7)},The Waterfront,,Confirmed,,,21:15,£50,The Waterfront; Riff Night,`, gcsv.slice(0, 2).join(" / "));
  check("with no date left blank, not the stand-in", gcsv[3] === ",Brickmakers,Riff Night,Confirmed,,,,,,", gcsv[3]);

  // 12. Other screens
  await tab(J, "Follow-ups").click();
  await shot(J, "11-setlist-after");
  for (const w of [360, 390]) {
    await J.setViewportSize({ width: w, height: 760 });
    const squashed = await J.evaluate(() => [...document.querySelectorAll("#tabs button")].filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.textContent));
    check(`the tabs fit a ${w}px-wide phone`, squashed.length === 0, squashed.join());
  }
  // Hiding someone (like an assistant's login) from the names on Follow-ups
  await tab(J, "Band").click();
  await J.locator(".members li", { hasText: "sam@sir.test" }).getByLabel("Hide from Follow-ups").check();
  check("an admin can hide someone from Follow-ups", await until(J, () => window.__fake.state().members["sam@sir.test"].hideFromFollowUps === true));
  await tab(J, "Follow-ups").click();
  const names = async () => J.getByRole("radiogroup", { name: "Whose follow-ups" }).innerText();
  check("they're gone from the row of names", await until(J, () => !!document.querySelector(".who")) && !(await names()).includes("Sam") && (await names()).includes("Kate"), await names());
  await tab(J, "Band").click();
  await J.locator(".members li", { hasText: "sam@sir.test" }).getByLabel("Hide from Follow-ups").uncheck();
  check("unticking brings them back", await until(J, () => window.__fake.state().members["sam@sir.test"].hideFromFollowUps === false));
  await tab(J, "Follow-ups").click();
  check("on the row of names", await until(J, () => document.querySelector(".who")?.textContent.includes("Sam")));

  // Something going wrong is shown on the screen
  await J.evaluate(() => window.dispatchEvent(new ErrorEvent("error", { error: new Error("test problem"), message: "test problem" })));
  check("an error shows on the screen, with a way to reload", /test problem/.test(await text(J, "#trouble")) && await J.locator("#trouble").getByRole("button", { name: "Reload" }).isVisible());
  await J.locator("#trouble").getByRole("button", { name: "Hide" }).click();
  // Stuck loading (the band list never arrives) says what it's waiting for
  await J.evaluate(() => sessionStorage.setItem("sirfake-hang", "1"));
  await J.reload();
  check("stuck on Loading says what it's waiting for", await until(J, () => /Still waiting for the band list/.test(document.querySelector(".stuck")?.textContent || ""), undefined, 20000));
  check("and offers Reload and Start fresh", await J.locator(".stuck").getByRole("button", { name: "Reload" }).isVisible() && await J.locator(".stuck").getByRole("button", { name: "Start fresh" }).isVisible());
  await J.evaluate(() => sessionStorage.removeItem("sirfake-hang"));
  await J.locator(".stuck").getByRole("button", { name: "Start fresh" }).click();
  await J.waitForFunction(() => window.__fake);
  check("and the app loads again", await until(J, () => !document.querySelector("#tabs").hidden));

  // A read-only login (like Claude's helper): sees everything, changes nothing
  await tab(J, "Band").click();
  await J.locator("#main").getByLabel("Name").fill("Eve");
  await J.locator("#main").getByLabel("Email").fill("eve@sir.test");
  await J.locator("#main").getByLabel(/Read only: they can/).check();
  await J.getByRole("button", { name: "Add to the band list" }).click();
  check("an admin can add someone read only", await until(J, () => window.__fake.state().members["eve@sir.test"]?.readOnly === true && window.__fake.state().members["eve@sir.test"]?.admin === false));
  check("they're marked read only on the band list", await until(J, () => /Read only/.test([...document.querySelectorAll(".members li")].find(li => li.textContent.includes("eve@sir.test"))?.textContent || "")));
  await E.getByRole("button", { name: "Check again" }).click();
  check("a read-only login gets in and sees the contacts", await until(E, () => !document.querySelector("#tabs").hidden && document.querySelectorAll(".set-item").length > 0));
  await E.getByRole("button", { name: "Add a contact" }).click();
  await E.getByRole("dialog").getByLabel("Name").fill("Should not save");
  await pick(E, "Type", "Venue");
  await E.getByRole("button", { name: "Add contact" }).click();
  check("but can't change anything, and is told why", await until(E, () => /read-only access/.test(document.querySelector("#toast")?.textContent || "")) && !Object.values(await E.evaluate(() => window.__fake.state().contacts)).some(c => c.name === "Should not save"));
  await tab(J, "Follow-ups").click();
  check("and isn't in the row of names on Follow-ups", await until(J, () => !!document.querySelector(".who")) && !(await names()).split("\n").map(x => x.trim()).includes("Eve"), await names());
  await J.getByRole("button", { name: "Add a contact" }).click();
  check("or offered as someone to look after a contact", !(await J.getByRole("dialog").getByLabel("Looked after by").innerText()).includes("Eve"));
  await J.getByRole("button", { name: "Close" }).click();

  // A link to one contact (the Home Screen widget's rows) opens that contact
  const [linkId, linkName] = await J.evaluate(() => Object.entries(window.__fake.state().contacts).map(([id, c]) => [id, c.name])[0]);
  await J.goto("about:blank");
  await J.goto(BASE + "#contact=" + linkId);
  await J.waitForFunction(() => window.__fake);
  check("a link to a contact opens it once the contacts load", await until(J, n => !document.querySelector("#sheet").hidden && document.querySelector("#sheet-title")?.textContent === n, linkName));
  check("and the address drops the link, so a reload won't open it again", await J.evaluate(() => location.hash === ""));
  await J.getByRole("button", { name: "Close" }).click();
  await J.evaluate(id => { location.hash = "contact=" + id; }, linkId);
  check("a link that arrives while the app is open opens the contact too", await until(J, n => !document.querySelector("#sheet").hidden && document.querySelector("#sheet-title")?.textContent === n, linkName));
  await J.getByRole("button", { name: "Close" }).click();
  await J.evaluate(() => { location.hash = "contact=notacontact"; });
  check("a link to a deleted contact says so", await until(J, () => /isn't in the CRM any more/.test(document.querySelector("#toast")?.textContent || "")) && await J.evaluate(() => document.querySelector("#sheet").hidden));

  // A long list (the band's grown to dozens of contacts) still fits the screen
  await J.evaluate(async () => {
    const B = await import("/backend.js?v=6"); // (the stand-in database the app is using)
    for (let i = 0; i < 60; i++) B.addContact({ name: `Venue number ${i}`, type: "venue", venue: "Bridewell Lane, Acle NR13 3RA", method: "", handle: "", owner: "josh@sir.test", firstContacted: "", status: "contacted", nextAction: "", notes: "", log: [] }, "josh@sir.test");
  });
  check("a list of 60+ follow-ups stays on screen, top to bottom", await until(J, () => {
    const names = [...document.querySelectorAll(".setlist .set-name")];
    return names.length > 60 && names.every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }) && document.documentElement.scrollWidth <= innerWidth;
  }));
  await J.setViewportSize({ width: 1280, height: 860 });
  await shot(J, "12-desktop");
  await tab(J, "Gigs").click();
  await J.getByRole("radio", { name: "Calendar" }).click();
  await toMonth(J, day(7));
  await shot(J, "18-desktop-calendar");
  check("nothing went wrong on screen along the way", (await J.locator("#trouble").count()) === 0 && (await Sm.locator("#trouble").count()) === 0);
  await tab(J, "Band").click();
  await J.getByRole("button", { name: "Sign out" }).click();
  check("signing out goes back to the sign-in screen", await until(J, () => document.querySelector(".gate h2")?.textContent === "Gig contacts"));

  check("no errors", errors.length === 0, errors.slice(0, 5).join(" | "));
  console.log(results.join("\n"));
  console.log(`${results.filter(r => r.startsWith("PASS")).length}/${results.length} passed`);
  await browser.close();
})();
