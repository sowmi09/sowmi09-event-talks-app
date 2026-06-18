# BigQuery Release Notes App — Project Deep Dive

## 🗂️ Project Structure

```
bq-release-notes/
├── app.py                    ← Server-side: Flask backend
├── templates/
│   └── index.html            ← HTML shell (rendered once by Flask)
├── static/
│   ├── css/style.css         ← All visual styling & design tokens
│   └── js/app.js             ← Client-side logic (fetch, render, filter, tweet)
└── .gitignore
```

---

## ✨ Main Features

| # | Feature | Where it lives |
|---|---------|----------------|
| 1 | **Live feed fetcher** — pulls BigQuery release notes from Google's Atom XML feed | `app.py` |
| 2 | **In-memory cache** — avoids re-fetching on every page load; invalidated on demand | `app.py` |
| 3 | **Skeleton loader** — animated placeholder cards shown while data is loading | `app.js` |
| 4 | **Type filter pills** — dynamically built from real update types (Feature, Change, Issue…) | `app.js` |
| 5 | **Live search** — filters cards in real-time as you type, no round-trip to server | `app.js` |
| 6 | **Stats bar** — shows total updates and currently visible count | `app.js` |
| 7 | **Card selection** — click any card to highlight/select it | `app.js` |
| 8 | **Tweet / Post to X modal** — pre-filled, editable tweet with 280-char ring counter | `app.js` + `index.html` |
| 9 | **Toast notifications** — success / error / warning pop-ups (bottom-right) | `app.js` |
| 10 | **Graceful error fallback** — serves stale cached data if the upstream feed fails | `app.py` |
| 11 | **Responsive design** — works on mobile via CSS media queries | `style.css` |

---

## 🖥️ Server Side — `app.py`

The server is a **Python Flask** application with **3 routes** and several helper utilities.

### Routes

| Route | Method | Purpose |
|-------|--------|---------|
| `/` | `GET` | Serves the HTML shell (`index.html`) |
| `/api/releases` | `GET` | Returns all parsed release notes as JSON |
| `/api/releases?refresh=true` | `GET` | Forces a fresh fetch from Google's feed, bypasses cache |

### Helper Functions

```
fetch_and_parse_feed()
    └── requests.get(FEED_URL)          ← HTTP call to Google's Atom XML
    └── ET.fromstring(response.content) ← Parse XML with ElementTree
    └── parse_html_content(content_html)← Split one entry's HTML by <h3> headers
    └── strip_tags(html_content)        ← Convert HTML → plain text (for tweets)
    └── generate_tweet_text(...)        ← Build a ≤280-char tweet string
```

### The In-Memory Cache

```python
cache = {
    "data":         [],    # list of parsed entry dicts
    "last_updated": None   # timestamp string
}
```

> [!NOTE]
> The cache lives in the Python process memory. It is populated once at startup and on every forced refresh. It resets if the server restarts.

### `MLStripper` class

A custom HTML parser that walks the HTML content of each release note and strips all tags, leaving only plain text. This plain text is what gets pre-filled into the tweet compose box.

---

## 🌐 Client Side

The client side is split across three files with clear responsibilities.

### `index.html` — The HTML Shell

Flask renders this **once**. It contains:
- The **header** (title, subtitle, "Official Docs" link)
- The **toolbar** (search input + filter pill container + refresh button)
- The **stats bar** (two counter chips)
- An empty `<main id="release-feed">` — **JavaScript fills this at runtime**
- The **Tweet modal** (hidden by default, toggled by JS)
- The **toast area** (empty div; JS injects notifications here)
- A `<script>` tag loading `app.js` at the bottom

### `app.js` — The Frontend Brain

#### State object (single source of truth)
```javascript
const state = {
  releases:     [],      // full list from API
  filtered:     [],      // subset matching active filter + search
  activeFilter: 'All',
  searchQuery:  '',
  loading:      false,
  updatedAt:    null,
};
```

#### Key functions

| Function | What it does |
|----------|--------------|
| `fetchReleases(forceRefresh)` | Calls `/api/releases`, handles loading state, delegates to `buildFilters()` + `applyFilter()` |
| `buildFilters()` | Reads unique `type` values from `state.releases` and injects pill buttons into the DOM |
| `applyFilter()` | Applies both the active pill filter AND the search query to produce `state.filtered`, then calls `renderFeed()` |
| `renderFeed()` | Groups `state.filtered` by date, builds HTML strings and injects them into `<main>` |
| `renderCard(r)` | Builds a single card's HTML, including the type-colored badge, content, doc link, and Tweet button |
| `renderSkeletons(n)` | Shows `n` shimmer placeholder cards while data loads |
| `openTweetModal(text)` | Populates the textarea and makes the modal visible |
| `updateCharRing()` | Recomputes the SVG ring offset and character countdown as you type |
| `postTweet()` | Opens `twitter.com/intent/tweet?text=...` in a new popup window |
| `showToast(msg, kind, icon)` | Creates a toast div, appends it to the toast area, removes it after 3.8s |

### `style.css` — Design System

Organised as CSS custom properties (design tokens) at the top, then component-level blocks:

| Section | Key technique |
|---------|--------------|
| `:root` variables | Single source of truth for all colours, shadows, radii, transitions |
| `.ambient-orb` | Fixed-position blurred radial gradients that float with a keyframe animation |
| `.skeleton` / `@keyframes shimmer` | Gradient sweep animation simulating loading state |
| `.release-card::before` | A 3px left border that uses `--type-color` (set inline by JS per card) and fades in on hover |
| `.char-ring` / `.ring-fill` | An SVG circle whose `stroke-dashoffset` JS manipulates to draw a progress ring |
| `.modal-overlay` / `.modal` | Backdrop blur + spring-easing scale animation for the tweet dialog |
| `.toast` / `@keyframes toastIn` | Slide-in from right with a spring curve |

---

## 🔄 Sample Flow: "User opens the app for the first time"

```
Browser                         Flask (app.py)               Google Cloud
  │                                  │                              │
  │  GET /                           │                              │
  ├─────────────────────────────────►│                              │
  │                                  │  render_template('index.html')
  │◄─────────────────────────────────│                              │
  │  200 OK  HTML page               │                              │
  │                                  │                              │
  │  (browser parses HTML,           │                              │
  │   loads style.css + app.js)      │                              │
  │                                  │                              │
  │  app.js boots → fetchReleases()  │                              │
  │  renderSkeletons(7) shown        │                              │
  │                                  │                              │
  │  GET /api/releases               │                              │
  ├─────────────────────────────────►│                              │
  │                                  │  cache is empty?  YES        │
  │                                  │  fetch_and_parse_feed()      │
  │                                  │  GET bigquery-release-notes.xml
  │                                  ├─────────────────────────────►│
  │                                  │◄─────────────────────────────│
  │                                  │  200 OK  Atom XML            │
  │                                  │                              │
  │                                  │  ET.fromstring(xml)          │
  │                                  │  for each <entry>:           │
  │                                  │    parse_html_content()      │
  │                                  │    strip_tags()              │
  │                                  │    generate_tweet_text()     │
  │                                  │  cache['data'] = entries     │
  │                                  │                              │
  │◄─────────────────────────────────│                              │
  │  200 OK  JSON                    │                              │
  │  { status, updated_at, data[] }  │                              │
  │                                  │                              │
  │  state.releases = json.data      │                              │
  │  buildFilters()  → inject pills  │                              │
  │  applyFilter()   → renderFeed()  │                              │
  │  skeleton cards replaced by      │                              │
  │  real date-grouped cards         │                              │
```

---

## 🔄 Sample Flow: "User clicks Refresh"

```
Browser (app.js)                Flask (app.py)               Google Cloud
  │                                  │                              │
  │  refreshBtn click                │                              │
  │  fetchReleases(forceRefresh=true)│                              │
  │  renderSkeletons(7)              │                              │
  │                                  │                              │
  │  GET /api/releases?refresh=true  │                              │
  ├─────────────────────────────────►│                              │
  │                                  │  force_refresh = true        │
  │                                  │  bypass cache check          │
  │                                  │  fetch_and_parse_feed()      │
  │                                  ├─────────────────────────────►│
  │                                  │◄─────────────────────────────│
  │                                  │  fresh XML                   │
  │                                  │  re-populate cache           │
  │◄─────────────────────────────────│                              │
  │  200 OK  JSON (fresh data)       │                              │
  │                                  │                              │
  │  showToast('Feed refreshed ✅')   │                              │
  │  renderFeed() with fresh cards   │                              │
```

---

## 🔄 Sample Flow: "User tweets a release note"

```
User                  Browser (app.js)               Twitter/X
  │                        │                               │
  │  clicks "Post to X"    │                               │
  │  on a release card     │                               │
  │───────────────────────►│                               │
  │                        │  openTweetModal(tweet_text)   │
  │                        │  ← tweet_text was pre-built   │
  │                        │    by generate_tweet_text()   │
  │                        │    on the SERVER at parse time│
  │                        │                               │
  │  Modal appears with    │                               │
  │  editable tweet text   │                               │
  │  + char ring counter   │                               │
  │◄───────────────────────│                               │
  │                        │                               │
  │  (user edits if needed)│                               │
  │  clicks "Open X to Post"                               │
  │───────────────────────►│                               │
  │                        │  postTweet()                  │
  │                        │  encodeURIComponent(text)     │
  │                        │  window.open(                 │
  │                        │   'twitter.com/intent/tweet   │
  │                        │    ?text=...'                 │
  │                        │  )                            │
  │                        ├──────────────────────────────►│
  │                        │                               │  X composer
  │                        │                               │  opens in
  │                        │                               │  new popup
  │                        │◄──────────────────────────────│
  │                        │  showToast('X composer opened🐦')
  │◄───────────────────────│                               │
```

---

## 📦 JSON Response Shape (from `/api/releases`)

```json
{
  "status": "success",
  "updated_at": "2026-06-18 14:35:22",
  "data": [
    {
      "id":         "note_1",
      "date":       "June 12, 2026",
      "type":       "Feature",
      "content":    "<p>BigQuery now supports...</p>",
      "plain_text": "BigQuery now supports...",
      "link":       "https://cloud.google.com/bigquery/docs/release-notes#june_12_2026",
      "tweet_text": "BigQuery Release (June 12, 2026)\n[Feature] BigQuery now supports...\n\nhttps://..."
    },
    ...
  ]
}
```

> [!TIP]
> Notice that `content` is **raw HTML** (rendered directly in the card), while `plain_text` is the stripped version used to build the tweet. Both are computed **once on the server** at parse time — the client never strips HTML itself.
