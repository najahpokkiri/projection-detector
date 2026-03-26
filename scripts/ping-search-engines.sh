#!/bin/bash
# Run this after every deploy to notify search engines of updates

DOMAIN="https://www.projectionfinder.com"
INDEXNOW_KEY="e50ea76ae6136d530116bacd01a406d5"

echo "Pinging search engines..."

# Google Sitemap Ping
curl -s "https://www.google.com/ping?sitemap=${DOMAIN}/sitemap.xml" > /dev/null
echo "  Google sitemap pinged"

# Bing IndexNow (also covers Yandex, Seznam, Naver)
RESPONSE=$(curl -s -w "\n%{http_code}" "https://api.indexnow.org/indexnow" \
  -H "Content-Type: application/json" \
  -d '{
    "host": "www.projectionfinder.com",
    "key": "'"$INDEXNOW_KEY"'",
    "urlList": [
      "'"$DOMAIN"'/",
      "'"$DOMAIN"'/blog/",
      "'"$DOMAIN"'/blog/how-to-find-shapefile-projection/",
      "'"$DOMAIN"'/blog/how-to-find-geojson-projection/",
      "'"$DOMAIN"'/blog/how-to-find-csv-coordinates-projection/",
      "'"$DOMAIN"'/blog/how-to-find-excel-coordinates-projection/",
      "'"$DOMAIN"'/blog/how-to-find-geotiff-projection/",
      "'"$DOMAIN"'/blog/convert-wkt-to-epsg-code/",
      "'"$DOMAIN"'/blog/gis-data-showing-at-0-0-null-island/",
      "'"$DOMAIN"'/blog/nad83-vs-wgs84-datum-offset/",
      "'"$DOMAIN"'/blog/what-is-a-prj-file/",
      "'"$DOMAIN"'/blog/crs-could-not-be-parsed/",
      "'"$DOMAIN"'/blog/geotiff-missing-projection/",
      "'"$DOMAIN"'/blog/reproject-shapefiles-online/"
    ]
  }')

HTTP_CODE=$(echo "$RESPONSE" | tail -1)
echo "  IndexNow response: $HTTP_CODE (200/202 = success)"

echo "Done! Search engines notified."
