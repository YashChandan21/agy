import time
import re
import urllib.request
import xml.etree.ElementTree as ET
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

# Feed URL
FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

# Simple in-memory cache
feed_cache = {
    "items": None,
    "last_updated": 0,
    "source_url": FEED_URL
}
CACHE_DURATION_SECS = 900  # 15 minutes

def parse_xml_feed(xml_data):
    """
    Parses the Atom XML feed data and splits entries into individual release items.
    """
    root = ET.fromstring(xml_data)
    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    entries = root.findall('.//atom:entry', ns)
    
    parsed_items = []
    global_index = 0
    
    for entry in entries:
        title_elem = entry.find('atom:title', ns)
        date_str = title_elem.text if title_elem is not None else "Unknown Date"
        
        updated_elem = entry.find('atom:updated', ns)
        updated_iso = updated_elem.text if updated_elem is not None else ""
        
        content_elem = entry.find('atom:content', ns)
        content_html = content_elem.text if content_elem is not None else ""
        
        # Split daily content by <h3> to isolate individual updates
        # e.g., <h3>Feature</h3> <p>...</p> <h3>Issue</h3> <p>...</p>
        parts = re.split(r'<h3>', content_html, flags=re.IGNORECASE)
        
        # Preamble (any text before the first <h3> tag)
        preamble = parts[0].strip()
        if preamble and not preamble.startswith('<'):
            parsed_items.append({
                "id": f"item_{global_index}",
                "date": date_str,
                "updated": updated_iso,
                "category": "General",
                "html": preamble
            })
            global_index += 1
            
        for part in parts[1:]:
            sub_parts = re.split(r'</h3>', part, maxsplit=1, flags=re.IGNORECASE)
            if len(sub_parts) == 2:
                category = sub_parts[0].strip()
                html = sub_parts[1].strip()
                
                # Exclude issues, deprecations, and breaking changes
                cat_lower = category.lower()
                if any(x in cat_lower for x in ["issue", "deprecated", "breaking", "recommendation"]):
                    continue
                    
                parsed_items.append({
                    "id": f"item_{global_index}",
                    "date": date_str,
                    "updated": updated_iso,
                    "category": category,
                    "html": html
                })
                global_index += 1
            else:
                parsed_items.append({
                    "id": f"item_{global_index}",
                    "date": date_str,
                    "updated": updated_iso,
                    "category": "Update",
                    "html": part.strip()
                })
                global_index += 1
                
    return parsed_items

def fetch_feed_data():
    """
    Fetches XML feed content. Uses urllib to fetch data.
    """
    req = urllib.request.Request(
        FEED_URL, 
        headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) BigQueryReleaseNotesTracker/1.0'}
    )
    with urllib.request.urlopen(req, timeout=15) as response:
        return response.read()

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/updates')
def get_updates():
    """
    API endpoint that returns the parsed release notes.
    Accepts force_refresh=true query param to bypass cache.
    """
    force_refresh = request.args.get('force_refresh', 'false').lower() == 'true'
    current_time = time.time()
    
    # Check if cache is valid and refresh is not forced
    if not force_refresh and feed_cache["items"] is not None and (current_time - feed_cache["last_updated"] < CACHE_DURATION_SECS):
        return jsonify({
            "status": "success",
            "cached": True,
            "last_updated": feed_cache["last_updated"],
            "data": feed_cache["items"]
        })
        
    try:
        xml_data = fetch_feed_data()
        items = parse_xml_feed(xml_data)
        
        # Update cache
        feed_cache["items"] = items
        feed_cache["last_updated"] = current_time
        
        return jsonify({
            "status": "success",
            "cached": False,
            "last_updated": current_time,
            "data": items
        })
    except Exception as e:
        # If fetch fails but we have cached data, return the cached data with a warning
        if feed_cache["items"] is not None:
            return jsonify({
                "status": "partial_success",
                "message": f"Failed to fetch live feed ({str(e)}). Returning cached data.",
                "cached": True,
                "last_updated": feed_cache["last_updated"],
                "data": feed_cache["items"]
            })
            
        return jsonify({
            "status": "error",
            "message": f"Failed to fetch feed: {str(e)}"
        }), 500

if __name__ == '__main__':
    app.run(debug=True, port=5000)
