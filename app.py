import re
import html
import logging
import requests
import xml.etree.ElementTree as ET
from datetime import datetime
from html.parser import HTMLParser
from flask import Flask, jsonify, render_template, request

# Setup logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

# In-memory cache
cache = {
    "data": [],
    "last_updated": None
}

class MLStripper(HTMLParser):
    def __init__(self):
        super().__init__()
        self.reset()
        self.convert_charrefs = True
        self.text = []
        
    def handle_data(self, d):
        self.text.append(d)
        
    def get_data(self):
        return ''.join(self.text)

def strip_tags(html_content):
    """Strip HTML tags and return clean plain text."""
    s = MLStripper()
    try:
        s.feed(html_content)
        plain = s.get_data()
    except Exception as e:
        logger.warning(f"HTMLParser failed: {e}. Falling back to regex strip.")
        plain = re.sub(r'<[^>]+>', '', html_content)
    
    # Replace multiple spaces/newlines with a single space
    plain = re.sub(r'\s+', ' ', plain).strip()
    # Decode HTML entities just in case
    return html.unescape(plain)

def parse_html_content(content_html):
    """Split HTML content by <h3> headers to get individual updates."""
    if not content_html:
        return []
        
    if '<h3>' not in content_html:
        return [{'type': 'Update', 'content': content_html}]
        
    parts = re.split(r'<h3>(.*?)</h3>', content_html)
    updates = []
    
    # Text before the first <h3> (if any)
    if parts[0].strip():
        updates.append({
            'type': 'General',
            'content': parts[0].strip()
        })
        
    # Process paired elements: parts[i] = Type, parts[i+1] = HTML content
    for i in range(1, len(parts), 2):
        if i < len(parts):
            update_type = parts[i].strip()
            update_body = parts[i+1].strip() if i+1 < len(parts) else ""
            if update_body:
                updates.append({
                    'type': update_type,
                    'content': update_body
                })
    return updates

def generate_tweet_text(date, update_type, plain_text, link):
    """Generate a character-limited text for X/Twitter sharing."""
    # Prefix format
    prefix = f"BigQuery Release ({date})\n[{update_type}] "
    
    # Twitter link takes 23 characters.
    # Tweet limit: 280.
    # Max length of text content = 280 - len(prefix) - 2 (newlines) - 23 (url) - 3 (...)
    max_text_len = 280 - len(prefix) - 2 - 23 - 3
    if max_text_len < 40:
        max_text_len = 100  # Fallback just in case
        
    if len(plain_text) > max_text_len:
        truncated = plain_text[:max_text_len].strip()
        # Cut back to last space to avoid cutting words
        last_space = truncated.rfind(' ')
        if last_space > max_text_len - 20:
            truncated = truncated[:last_space]
        plain_text = truncated + "..."
        
    return f"{prefix}{plain_text}\n\n{link}"

def fetch_and_parse_feed():
    """Fetch the RSS/Atom feed and parse it into structured JSON-ready format."""
    logger.info("Fetching release notes feed...")
    try:
        response = requests.get(FEED_URL, timeout=15)
        response.raise_for_status()
    except Exception as e:
        logger.error(f"Error fetching feed: {e}")
        raise
        
    try:
        root = ET.fromstring(response.content)
        # Namespace map (Atom)
        ns = {'atom': 'http://www.w3.org/2005/Atom'}
        
        entries = []
        # Unique ID generator helper
        id_counter = 0
        
        for entry in root.findall('atom:entry', ns):
            date_str = entry.find('atom:title', ns).text.strip()
            # Try to get alternate link
            link_elem = entry.find("atom:link[@rel='alternate']", ns)
            if link_elem is None:
                link_elem = entry.find("atom:link", ns)
            
            entry_link = link_elem.attrib.get('href', '') if link_elem is not None else ''
            
            # Content
            content_elem = entry.find('atom:content', ns)
            content_html = content_elem.text if content_elem is not None else ""
            
            # Parse individual updates inside the entry
            parsed_updates = parse_html_content(content_html)
            
            for update in parsed_updates:
                id_counter += 1
                plain_desc = strip_tags(update['content'])
                tweet_text = generate_tweet_text(date_str, update['type'], plain_desc, entry_link)
                
                entries.append({
                    'id': f"note_{id_counter}",
                    'date': date_str,
                    'type': update['type'],
                    'content': update['content'],
                    'plain_text': plain_desc,
                    'link': entry_link,
                    'tweet_text': tweet_text
                })
                
        return entries
    except Exception as e:
        logger.error(f"Error parsing feed XML: {e}")
        raise

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def get_releases():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    
    # If cache is empty or refresh is requested
    if not cache['data'] or force_refresh:
        try:
            entries = fetch_and_parse_feed()
            cache['data'] = entries
            cache['last_updated'] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        except Exception as e:
            if cache['data']:
                logger.warning(f"Failed to fetch feed, serving cached data. Error: {e}")
                return jsonify({
                    'status': 'warning',
                    'message': 'Failed to fetch latest updates. Serving cached data.',
                    'updated_at': cache['last_updated'],
                    'data': cache['data']
                })
            else:
                return jsonify({
                    'status': 'error',
                    'message': f'Failed to fetch and parse release notes: {str(e)}',
                    'data': []
                }), 500
                
    return jsonify({
        'status': 'success',
        'updated_at': cache['last_updated'],
        'data': cache['data']
    })

if __name__ == '__main__':
    # Initialize cache on startup
    try:
        entries = fetch_and_parse_feed()
        cache['data'] = entries
        cache['last_updated'] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    except Exception as e:
        logger.error(f"Failed to initialize cache: {e}")
        
    app.run(debug=True, port=5000)
