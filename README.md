# BigQuery Release Notes · Live Feed

> A Python Flask web application that fetches, parses, and displays Google BigQuery release notes in real time — with live search, type filtering, and one-click sharing to X (Twitter).

---

## ✨ Features

- 📡 **Live feed** — pulls directly from [Google Cloud's official BigQuery Atom XML feed](https://docs.cloud.google.com/feeds/bigquery-release-notes.xml)
- ⚡ **In-memory cache** — avoids redundant upstream calls; refreshed on demand
- 🔍 **Live search** — filter entries by keyword instantly, no page reload
- 🏷️ **Type filter pills** — filter by update type: `Feature`, `Change`, `Issue`, `Deprecation`, `Security`, `General`
- 📊 **Stats bar** — shows total updates and currently visible count
- 🐦 **Post to X (Twitter)** — pre-filled, editable tweet composer with a 280-character ring counter
- 🔔 **Toast notifications** — real-time success / warning / error feedback
- 💀 **Skeleton loader** — animated shimmer placeholders while data loads
- 🛡️ **Graceful fallback** — serves stale cached data if the upstream feed is temporarily unavailable
- 📱 **Responsive design** — works on desktop and mobile

---

## 🗂️ Project Structure

```
bq-release-notes/
├── app.py                   # Flask backend — fetches, parses, caches, serves JSON
├── templates/
│   └── index.html           # HTML shell (rendered once by Flask)
├── static/
│   ├── css/
│   │   └── style.css        # Design system, animations, component styles
│   └── js/
│       └── app.js           # Client-side logic — fetch, render, filter, tweet
├── .gitignore
└── README.md
```

---

## 🚀 Getting Started

### Prerequisites

- Python 3.8 or higher
- `pip`

### Installation

**1. Clone the repository**

```bash
git clone https://github.com/sowmi09/sowmi09-event-talks-app.git
cd sowmi09-event-talks-app
```

**2. Create and activate a virtual environment** *(recommended)*

```bash
# macOS / Linux
python -m venv venv
source venv/bin/activate

# Windows
python -m venv venv
venv\Scripts\activate
```

**3. Install dependencies**

```bash
pip install flask requests
```

**4. Run the app**

```bash
python app.py
```

**5. Open in your browser**

```
http://localhost:5000
```

The cache is pre-warmed at startup — release notes will be ready the moment the page loads.

---

## 🔌 API Reference

### `GET /`
Serves the main HTML page.

---

### `GET /api/releases`

Returns all parsed BigQuery release notes from the in-memory cache.

**Query Parameters**

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `refresh` | `boolean` | `false` | Set to `true` to bypass cache and fetch fresh data from Google |

**Example Request**
```
GET /api/releases
GET /api/releases?refresh=true
```

**Example Response**
```json
{
  "status": "success",
  "updated_at": "2026-06-18 14:35:22",
  "data": [
    {
      "id": "note_1",
      "date": "June 12, 2026",
      "type": "Feature",
      "content": "<p>BigQuery now supports...</p>",
      "plain_text": "BigQuery now supports...",
      "link": "https://cloud.google.com/bigquery/docs/release-notes#june_12_2026",
      "tweet_text": "BigQuery Release (June 12, 2026)\n[Feature] BigQuery now supports...\n\nhttps://..."
    }
  ]
}
```

**Response Status Values**

| `status` | Meaning |
|----------|---------|
| `success` | Data returned from cache or freshly fetched |
| `warning` | Upstream fetch failed; stale cached data returned |
| `error` | Fetch failed and cache is empty (HTTP 500) |

---

## 🏗️ Architecture

```
Browser                        Flask (app.py)              Google Cloud
  │                                 │                            │
  │  GET /                          │                            │
  ├────────────────────────────────►│                            │
  │◄────────────────────────────────│ render_template()          │
  │  index.html                     │                            │
  │                                 │                            │
  │  app.js → GET /api/releases     │                            │
  ├────────────────────────────────►│                            │
  │                                 │  GET bigquery-release-     │
  │                                 │      notes.xml             │
  │                                 ├───────────────────────────►│
  │                                 │◄───────────────────────────│
  │                                 │  Parse XML → build dicts   │
  │◄────────────────────────────────│                            │
  │  JSON { status, data[] }        │                            │
  │                                 │                            │
  │  Render cards, filters, stats   │                            │
```

### Server-side (`app.py`)

| Component | Purpose |
|-----------|---------|
| `fetch_and_parse_feed()` | Fetches the Atom XML, parses each `<entry>`, splits updates by `<h3>` type headers |
| `parse_html_content()` | Splits a single entry's HTML blob into individual typed updates |
| `strip_tags()` / `MLStripper` | Converts raw HTML to plain text for tweet generation |
| `generate_tweet_text()` | Builds a ≤280-character tweet string with smart word-boundary truncation |
| In-memory `cache` dict | Stores parsed entries and timestamp; avoids repeated upstream calls |

### Client-side (`app.js`)

| Component | Purpose |
|-----------|---------|
| `state` object | Single source of truth for releases, filters, search query, loading flag |
| `fetchReleases()` | Calls `/api/releases`, manages loading state, delegates to render pipeline |
| `buildFilters()` | Dynamically generates filter pills from real update types in the data |
| `applyFilter()` | Combines active pill filter + search query to produce `state.filtered` |
| `renderFeed()` | Groups filtered entries by date and injects cards into the DOM |
| `openTweetModal()` / `postTweet()` | Opens the tweet composer; launches `twitter.com/intent/tweet` popup |
| `showToast()` | Displays auto-dismissing notification toasts |

---

## 🎨 UI Components

| Component | Description |
|-----------|-------------|
| **Header** | App title, subtitle, last-updated timestamp, link to official Google docs |
| **Toolbar** | Search input + type filter pills + Refresh button with spinner |
| **Stats Bar** | Live count of total and currently shown entries |
| **Release Cards** | Grouped by date; colour-coded badge per update type; hover and select states |
| **Tweet Modal** | Editable textarea, SVG character-count ring, "Open X to Post" button |
| **Toast Area** | Fixed bottom-right notification stack; auto-dismisses after 3.8s |
| **Skeleton Loader** | Shimmer placeholder cards shown during API fetch |

### Update Type Colours

| Type | Colour |
|------|--------|
| Feature | 🟢 Green |
| Change | 🟡 Amber |
| Issue | 🔴 Red |
| Deprecation | 🟣 Purple |
| Security | 🔵 Cyan |
| General | ⚫ Slate |

---

## 📦 Dependencies

| Package | Version | Purpose |
|---------|---------|---------|
| `flask` | ≥ 2.0 | Web framework — routing, templating, JSON responses |
| `requests` | ≥ 2.25 | HTTP client for fetching the XML feed |

All other libraries (`re`, `html`, `logging`, `xml.etree.ElementTree`, `datetime`, `html.parser`) are part of the Python standard library — no additional installs required.

---

## 🔧 Configuration

All configuration is done directly in `app.py`:

| Variable | Default | Description |
|----------|---------|-------------|
| `FEED_URL` | Google BQ Atom feed URL | Source XML feed |
| `port` in `app.run()` | `5000` | Local server port |
| `debug` in `app.run()` | `True` | Enable Flask debug mode (disable in production) |
| `timeout` in `requests.get()` | `15` seconds | HTTP timeout for upstream feed fetch |

---

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/your-feature-name`
3. Commit your changes: `git commit -m "Add your feature"`
4. Push to the branch: `git push origin feature/your-feature-name`
5. Open a Pull Request

---

## 📄 License

This project is open source and available under the [MIT License](LICENSE).

---

## 🔗 Links

- **Live Release Notes Feed**: [docs.cloud.google.com/feeds/bigquery-release-notes.xml](https://docs.cloud.google.com/feeds/bigquery-release-notes.xml)
- **Official BigQuery Release Notes**: [cloud.google.com/bigquery/docs/release-notes](https://cloud.google.com/bigquery/docs/release-notes)
- **Repository**: [github.com/sowmi09/sowmi09-event-talks-app](https://github.com/sowmi09/sowmi09-event-talks-app)
