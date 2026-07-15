#!/bin/bash
# Run after a material public content deploy to notify IndexNow participants.
# Google recrawls must be requested through Search Console URL Inspection or
# sitemap submission; the old unauthenticated Google ping endpoint is retired.

DOMAIN="https://www.projectionfinder.com"
INDEXNOW_KEY="e50ea76ae6136d530116bacd01a406d5"

echo "Submitting changed URLs to IndexNow..."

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

echo "Done! IndexNow participants notified. Submit the sitemap/priority URLs in Google Search Console separately."
