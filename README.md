# Mettle Comments

Pin comments to any element on a web page and discuss them with your team. Threads, replies, resolve/reopen, and live updates across everyone viewing the page.

## Set up (once)

Mettle Comments runs on Supabase (database, live updates, sign-in) and sends email from a Google Workspace or Gmail account.

**Google account**
1. On the sending account, turn on 2-Step Verification, then create an **app password** (Google Account → Security → App passwords). Workspace admins can disable app passwords; if the option is missing, ask yours.

**Supabase SQL Editor**: run these in order: [schema.sql](supabase/schema.sql), [mentions.sql](supabase/mentions.sql), [auth.sql](supabase/auth.sql), [sites.sql](supabase/sites.sql), [replies.sql](supabase/replies.sql), [reads.sql](supabase/reads.sql).

**Supabase Authentication**
1. **Emails → SMTP Settings**: enable custom SMTP. Sender email = the Google account, sender name `Mettle Comments`, host `smtp.gmail.com`, port `465`, username = the Google account, password = its app password.
2. **Sign In / Providers**: keep Email on, and turn **off** "Allow new users to sign up" so only invited people can join.
3. **URL Configuration**: Site URL = your live address; add it and `http://localhost:5173` to Redirect URLs (each followed by `/**`).
4. **Users → Invite user**: invite yourself. Everyone else can be invited from the toolbar.

**Supabase Edge Functions** (Verify JWT **off** for both; they check sign-in themselves)
- `notify-mentions`: [supabase/functions/notify-mentions/index.ts](supabase/functions/notify-mentions/index.ts)
- `invite-member`: [supabase/functions/invite-member/index.ts](supabase/functions/invite-member/index.ts)
- Secrets: `SMTP_USER` (the Google account), `SMTP_PASS` (its app password), `SITE_URL` (your live address)

**Local settings**: `.env.local` holds `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (set the same two on your host).

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:5173. Deploy with `vercel deploy --prod`.

## Using it

- **Sign in** with the email you were invited with; you'll get a one-time link.
- Press **C** (or click **Comment**) and click any element to pin a comment there. Type `@` to mention a teammate. @mentioned people, and on replies everyone already in the thread, get an email with a link to the comment.
- Click a pin to reply, resolve or reopen. **Threads** lists every comment on the page.
- The **invite** button (person with a plus) emails a teammate an invite. Click your avatar to change your name or sign out.

## Add it to another React app

Install it straight from GitHub (no login needed):

```bash
npm install github:joshuamettle/mettle-comments @supabase/supabase-js
```

Then render it once, anywhere in the app:

```jsx
import { MettleComments } from "mettle-comments";
import "mettle-comments/style.css";

<MettleComments
  supabaseUrl="https://jbwonjltoihajafeezyd.supabase.co"
  supabaseKey="sb_publishable_…"
/>
```

To get the latest version later, run `npm update mettle-comments`.

| Prop | Default | Description |
|------|---------|-------------|
| `supabaseUrl`, `supabaseKey` | – | Supabase project URL and publishable key (required) |
| `project` | `location.host` | Keeps this site's comments apart from other sites on the same Supabase project. Use the same value on several addresses (e.g. localhost and live) to share comments between them |
| `page` | `location.pathname` | Groups comments within a project; pass your own to share threads across URLs |
| `getState` | – | `() => state`: the UI state needed to see what's being commented on, e.g. `{ drawer: "filters" }`. Saved with each new comment (small, JSON-safe) |
| `restoreState` | – | `(state) => void \| Promise`: put the UI back into a saved state before a comment is shown |
| `onNavigate` | full page load | `(url) => void`: go to a comment on another page with your router, e.g. `url => router.push(url)` |

**Threads across pages and hidden UI.** The Threads panel lists comments on this page or across the whole project. Clicking one on another page takes you there and opens it. Each comment remembers its full URL (path, query and hash). For comments on UI that isn't always visible, such as drawers, modals and tabs, pass `getState` and `restoreState` so the panel can bring it back:

```jsx
const [drawer, setDrawer] = useState(null);

<MettleComments
  supabaseUrl="…" supabaseKey="…"
  getState={() => (drawer ? { drawer } : undefined)}
  restoreState={(state) => setDrawer(state?.drawer ?? null)}
/>
```

Closed `<details>` sections open automatically.

Each site you add it to must be in Supabase **Authentication → URL Configuration → Redirect URLs** (e.g. `https://my-prototype.vercel.app/**`) so sign-in links can return there. @mention emails link back to the site the comment was left on.

To make a pin survive layout changes, give the element a stable `data-comment-id="..."` attribute. Otherwise pins are anchored by `id` or by their position in the DOM.

## Releasing a new version

After changing anything in `src/mettle-comments/`, rebuild the package and push:

```bash
npm run build:lib
git add -A && git commit -m "Update widget" && git push
```

`lib/` is committed on purpose: it's what apps install.

## How it works

- `supabase/*.sql`: tables, access rules, sign-in profiles, mention trigger and Realtime setup.
- `supabase/functions/`: `notify-mentions` (mention emails) and `invite-member` (invites).
- `src/mettle-comments/`: the React widget and its Supabase data layer.
- `src/DemoPage.jsx`: a sample page to comment on.

## Access

Only invited, signed-in teammates can see or write comments. Anyone on the team can resolve a thread; only its author can delete a comment or thread. Each person can send up to 20 invites a day.
