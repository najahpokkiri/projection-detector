#!/bin/bash
# Run this after every deploy to notify search engines of updates

DOMAIN="https://projectionfinder.com"
INDEXNOW_KEY="e50ea76ae6136d530116bacd01a406d5"

echo "🔍 Pinging search engines..."

# Google Sitemap Ping
curl -s "https://www.google.com/ping?sitemap=${DOMAIN}/sitemap.xml" > /dev/null
echo "✓ Google sitemap pinged"

# Bing IndexNow (also covers Yandex, Seznam, Naver)
curl -s "https://api.indexnow.org/indexnow" \
  -H "Content-Type: application/json" \
  -d '{
    "host": "projectionfinder.com",
    "key": "'$INDEXNOW_KEY'",
    "urlList": [
      "'$DOMAIN'/",
      "'$DOMAIN'/blog/",
      "'$DOMAIN'/blog/how-to-find-shapefile-projection/",
      "'$DOMAIN'/blog/how-to-find-geojson-projection/",
      "'$DOMAIN'/blog/how-to-find-geotiff-projection/",
      "'$DOMAIN'/blog/gis-data-showing-at-0-0-null-island/",
      "'$DOMAIN'/blog/nad83-vs-wgs84-datum-offset/"
    ]
  }' > /dev/null
echo "✓ IndexNow pinged (Bing, Yandex, Seznam)"

echo "🚀 Done! Search engines notified."
