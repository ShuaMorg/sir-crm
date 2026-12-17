# SIR gig contacts

A small, phone-friendly app for Still in Ruin to keep track of the promoters, venues and bands
we're contacting about gigs: who's looking after each one, where it's at, and who needs chasing when.

- **Follow-ups**: your list of who to chase, taped to the floor like a setlist. What's due (or late),
  what's coming up in the next two weeks, and anything with no date. It starts on everyone's; tap You or
  someone's name at the top to see just theirs. Anyone booked stays on it while they have a next step
  planned (there may be more gigs to get from them), with their next gig shown.
- **Log**: next to every follow-up. Pick how you got in touch, say what happened (optional), where
  it's at and when to chase next. A few taps.
- **Contacts**: everyone, with search and filters. Tap one for the details, a button that opens
  Instagram, email, WhatsApp and so on, and its history.
- **+**: add a contact. Only the name and type are needed.
- **Gigs**: every gig, as a list (coming up, by month, then any with no date yet, with past gigs
  tucked away) or as a month calendar taped to the wall. A gig has a date (or none yet), venue,
  the night or event, whether it's pencilled
  in, confirmed or cancelled, load-in, doors and stage times, the fee, notes, and who's involved:
  any of the contacts (the promoter, the venue, the other bands). Add one from the Gigs tab, from a
  day on the calendar, or from a contact's page; adding one can mark that contact as booked.
- **Band**: who's on the band list, the link to share, spreadsheet downloads of the contacts and
  the gigs, and signing out. Admins can tick **Hide from Follow-ups** for anyone (an assistant's
  login, say) to keep their name out of the row of names on Follow-ups.
  When adding someone, **Read only** lets them see everything but change nothing (the database
  rules enforce it): that's for helper logins, like the one Claude uses to read the data. Read-only
  people aren't offered as owners of contacts or shown on Follow-ups.

Only people on the band list can see or change anything. Everyone signs in with their own email and
password. It works with no signal too: changes are kept on the phone and sent when it's back.

It's free to run: the database is Google Firebase on its free plan (far more than a band will ever
use), and the app itself is hosted on GitHub Pages.

## Setting it up (about 15 minutes, once)

You'll need a Google account to make the Firebase project. Nobody else in the band needs one.

### 0. Make the repository public, and turn on GitHub Pages

GitHub only hosts web pages for free from public repositories. Nothing private is in here: the
band's contacts are kept in Firebase, never in the code. (If you pay for GitHub Pro you can keep it
private and skip the first part.)

1. In this repository on GitHub, open **Settings**. Right at the bottom, under **Danger Zone**,
   press **Change visibility**, choose **Change to public**, and confirm.
2. Still in **Settings**, open **Pages** (in the left-hand menu). Under **Build and deployment**,
   set **Source** to **Deploy from a branch**, the branch to **main** and the folder to
   **/ (root)**, then press **Save**.
3. A minute or two later the app is at **https://shuamorg.github.io/sir-crm/**. It says "Not
   connected yet" until you've done step 5.

### 1. Make a Firebase project

1. Go to [console.firebase.google.com](https://console.firebase.google.com) and sign in.
2. Choose **Create a project**. Call it `SIR gig contacts`, and accept the terms.
3. Turn **Google Analytics** off (it isn't needed), then **Create project**, then **Continue**.

### 2. Turn on email and password sign-in

1. In the left-hand menu, open **Build**, then **Authentication**, then press **Get started**.
2. On the **Sign-in method** tab, choose **Email/Password**.
3. Turn on the first switch (**Email/Password**). Leave **Email link** off. Press **Save**.

### 3. Make the database

1. In the left-hand menu, open **Build**, then **Firestore Database**, then **Create database**.
2. If it asks for an edition, choose **Standard**.
3. For the location, choose **europe-west2 (London)**. Press **Next**.
4. Choose **Start in production mode**, then **Create**.

### 4. Paste in the rules (who's allowed in)

1. Still in **Firestore Database**, open the **Rules** tab.
2. Delete everything in the box, then paste in the whole of [firestore.rules](firestore.rules)
   from this repository.
3. Near the top, change `you@example.com` to **your** email address, in lower case. Use the
   address you'll sign in to the app with. This makes you the person who starts the band list.
4. Press **Publish**.

### 5. Connect the app to the project

1. Press the gear icon next to **Project Overview** (top left), then **Project settings**.
2. Under **Your apps**, press the **</>** (web) button.
3. Give it the nickname `SIR gig contacts`. Don't tick Firebase Hosting. Press **Register app**.
4. Firebase shows some code with `const firebaseConfig = { ... }` in it. Keep that page open.
5. In this repository on GitHub, open [config.js](config.js) and press the pencil icon (Edit).
6. Replace the values in it with the matching values from Firebase (`apiKey`, `authDomain`,
   `projectId`, `storageBucket`, `messagingSenderId` and `appId`), keeping the quote marks.
7. Press **Commit changes**.

These values only say where the database is, so it's fine for them to be in a public repository.
The rules from step 4 are what keep everyone else out.

### 6. Start the band list

1. Wait a minute or two for GitHub to publish the change, then open the app:
   **https://shuamorg.github.io/sir-crm/**
2. Tap **Create your account**, and use the email address you put in the rules.
3. You'll get an email with a link to confirm it's yours (check your spam folder). Open the link,
   come back to the app and tap **I've confirmed it**.
4. Type your name and tap **Start the band list**. You're in.

### 7. Add the band, and share the link

1. In the app, open the **Band** tab. Under **Add someone**, type each person's name and the email
   address they'll sign in with, then tap **Add to the band list**. Tick **They can add and remove
   people too** for anyone else who should be able to change the list.
2. Send the band the link: **https://shuamorg.github.io/sir-crm/** (the Band tab has a Copy button).
3. Each person opens it, taps **Create your account** with the email you added, confirms their
   email from the link they're sent, and they're in.
4. Worth telling them: on an iPhone, open the link in Safari, tap **Share**, then **Add to Home
   Screen**. On Android, open it in Chrome, tap the three dots, then **Add to Home screen**. It then
   opens like an app.

## Day to day

- **Someone forgot their password**: on the sign-in screen, type their email and tap **Forgot your
  password?**. They'll get a link to set a new one.
- **Someone leaves the band**: Band tab, **Remove**. Their contacts stay, still marked as theirs;
  change who's looking after them from each contact's **Edit**.
- **Backups**: Band tab, **Download the contacts** and **Download the gigs**, give you spreadsheet
  files of everything.
- **When the app gets an update that changes firestore.rules** (gigs did): do step 4 again with
  the new file, putting your email back in, then reload the app.
- **The confirmation emails come from a Firebase address** and can land in spam. To change the
  sender name, in Firebase open **Authentication**, then **Templates**.
- **Linking straight to a contact**: add `#contact=` and the contact's id to the app's address
  (the Home Screen widget does this for each follow-up). The contact opens once you're signed in.
  On Android, to have these links open the installed app rather than the browser: App info,
  **Open by default**, turn on **Open supported links**.

## If something's not right

- **You see "Nearly there" when setting up**: the email in the rules (step 4) doesn't match the one
  you signed up with, or the rules weren't published. Fix the rules, press Publish, then tap
  **Check again**.
- **A band member sees "Nearly there"**: they're not on the band list, or they signed up with a
  different email from the one you added. Add the email they used, then they tap **Check again**.
- **The Gigs tab says "Gigs aren't switched on yet"**: the rules in Firebase are from before gigs.
  Do step 4 again with the latest firestore.rules, then tap **Try again**.
- **The app sits on "Loading…"**: after about 12 seconds it says what it's waiting for. Try
  **Reload**; if that doesn't help, **Start fresh** clears the copy of the data kept on that phone
  and loads it again. If anything goes wrong it shows on screen; a screenshot helps fix it.
- **The app says "Not connected yet"**: config.js still has the placeholder values (step 5).
- **"Email and password sign-in isn't turned on"**: redo step 2.

## How it's built

A plain web page with no build step, so it can be edited straight on GitHub:

| File | What it does |
| --- | --- |
| `index.html`, `style.css` | The page and how it looks |
| `app.js` | All the screens |
| `backend.js` | Everything that talks to Firebase (signing in, and the database) |
| `config.js` | Which Firebase project to use |
| `firestore.rules` | Who can read and change what (pasted into Firebase, step 4) |
| `fonts/`, `icons/`, `manifest.webmanifest` | Typefaces (Anton and Fira Sans, under the OFL licence), home-screen icons |
| `tests/` | A browser test that runs the whole app against a stand-in for Firebase |

The database has three collections: `members/<email>` (the band list: name, and whether they can
change the list), `contacts/<id>` (name, type, venue or nights, contact method and handle,
who's looking after it, date first contacted, status, next step date, notes, and a history of
everything logged) and `gigs/<id>` (date, venue, night or event, status, the ids of the contacts
involved, load-in, doors and stage times, fee and notes). Dates are stored as `YYYY-MM-DD` and
times as `HH:MM`. The rules want every gig to have a date, so a gig with no date yet is stored as
`9999-12-31`; `backend.js` turns that back into "no date" for the rest of the app.

When you change `app.js`, `style.css` or `backend.js`, bump the `?v=` number where `index.html`
loads them (and where `app.js` imports `backend.js`), so phones fetch the new files.

To run the tests (needs Node.js and Playwright): serve this folder on port 8777
(`python3 -m http.server 8777`), then run `node tests/run.js`.
