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
    p.on("console", m => { if (m.type() === "error") errors.push(`${name}: ${m.text()}`); });
    p.on("pageerror", e => errors.push(`${name}: ${e.message}`));
    p.on("dialog", d => d.accept());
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
  check("his own follow-ups are empty (they're all Josh's)", /Nothing due/.test(await text(Sm, ".setlist")));
  await pick(Sm, "Whose follow-ups", "Everyone");
  check("but he can see everyone's", await until(Sm, () => document.querySelectorAll(".set-item").length === 4));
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
  check("deleted", await until(J, () => !Object.values(window.__fake.state().contacts).some(c => c.name === "Grave Danger")));
  check("and gone from Sam's phone", await until(Sm, () => true) && await (async () => { await tab(Sm, "Contacts").click(); return until(Sm, () => ![...document.querySelectorAll(".row-name")].some(e => e.textContent === "Grave Danger") && document.querySelectorAll(".row-name").length === 4); })());

  // 9. The spreadsheet
  await tab(J, "Band").click();
  const [dl] = await Promise.all([J.waitForEvent("download"), J.getByRole("button", { name: "Download the contacts" }).click()]);
  const csv = fs.readFileSync(await dl.path(), "utf8");
  check("the spreadsheet has everyone, with headings", csv.split("\r\n").length === 5 && csv.includes("Name,Type,Venue or nights") && csv.includes('"Saturday 14 March, support slot. £50 and a rider."'), csv.split("\r\n")[0]);

  // 10. Other screens
  await tab(J, "Follow-ups").click();
  await shot(J, "11-setlist-after");
  await J.setViewportSize({ width: 1280, height: 860 });
  await shot(J, "12-desktop");
  await J.getByRole("button", { name: "Sign out" }).click().catch(async () => { await tab(J, "Band").click(); await J.getByRole("button", { name: "Sign out" }).click(); });
  check("signing out goes back to the sign-in screen", await until(J, () => document.querySelector(".gate h2")?.textContent === "Gig contacts"));

  check("no errors", errors.length === 0, errors.slice(0, 5).join(" | "));
  console.log(results.join("\n"));
  console.log(`${results.filter(r => r.startsWith("PASS")).length}/${results.length} passed`);
  await browser.close();
})();
