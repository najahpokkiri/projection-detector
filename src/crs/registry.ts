/**
 * CRS Registry - Tiered loading of EPSG definitions
 *
 * Tier 1: Always bundled (~100 common codes)
 * Tier 2: Lazy loaded by region
 * Tier 3: Single fetch from epsg.io
 */

export interface CRSDefinition {
  epsg: number
  name: string
  proj4: string
  wkt: string
  bounds: [number, number, number, number] // [minX, minY, maxX, maxY]
  unit: 'degree' | 'metre' | 'foot'
  region?: string
}

/**
 * Tier 1 CRS definitions - always bundled
 * Includes the most common global and regional CRS codes
 */
const TIER1_CRS: CRSDefinition[] = [
  // Global Geographic
  {
    epsg: 4326,
    name: 'WGS 84',
    proj4: '+proj=longlat +datum=WGS84 +no_defs +type=crs',
    wkt: 'GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]',
    bounds: [-180, -90, 180, 90],
    unit: 'degree',
    region: 'Global',
  },
  {
    epsg: 4269,
    name: 'NAD83',
    proj4: '+proj=longlat +datum=NAD83 +no_defs +type=crs',
    wkt: 'GEOGCS["NAD83",DATUM["North_American_Datum_1983",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]',
    bounds: [-172.54, 23.81, -47.74, 86.46],
    unit: 'degree',
    region: 'USA',
  },
  {
    epsg: 4258,
    name: 'ETRS89',
    proj4: '+proj=longlat +ellps=GRS80 +no_defs +type=crs',
    wkt: 'GEOGCS["ETRS89",DATUM["European_Terrestrial_Reference_System_1989",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]',
    bounds: [-16.1, 32.88, 40.18, 84.17],
    unit: 'degree',
    region: 'Europe',
  },

  // Web Mercator
  {
    epsg: 3857,
    name: 'WGS 84 / Pseudo-Mercator',
    proj4:
      '+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null +wktext +no_defs +type=crs',
    wkt: 'PROJCS["WGS 84 / Pseudo-Mercator",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Mercator_1SP"],PARAMETER["central_meridian",0],PARAMETER["scale_factor",1],PARAMETER["false_easting",0],PARAMETER["false_northing",0],UNIT["metre",1]]',
    bounds: [-20037508.34, -20048966.1, 20037508.34, 20048966.1],
    unit: 'metre',
    region: 'Global',
  },

  // UK
  {
    epsg: 27700,
    name: 'OSGB 1936 / British National Grid',
    proj4:
      '+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +towgs84=446.448,-125.157,542.06,0.15,0.247,0.842,-20.489 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["OSGB 1936 / British National Grid",GEOGCS["OSGB 1936",DATUM["Ordnance_Survey_of_Great_Britain_1936",SPHEROID["Airy 1830",6377563.396,299.3249646]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",49],PARAMETER["central_meridian",-2],PARAMETER["scale_factor",0.9996012717],PARAMETER["false_easting",400000],PARAMETER["false_northing",-100000],UNIT["metre",1]]',
    bounds: [-103976.3, -16703.87, 652897.98, 1199851.44],
    unit: 'metre',
    region: 'UK',
  },

  // Ireland
  {
    epsg: 29903,
    name: 'TM75 / Irish Grid',
    proj4:
      '+proj=tmerc +lat_0=53.5 +lon_0=-8 +k=1.000035 +x_0=200000 +y_0=250000 +ellps=mod_airy +towgs84=482.5,-130.6,564.6,-1.042,-0.214,-0.631,8.15 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["TM75 / Irish Grid",GEOGCS["TM75",DATUM["Geodetic_Datum_of_1965",SPHEROID["Airy Modified 1849",6377340.189,299.3249646]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",53.5],PARAMETER["central_meridian",-8],PARAMETER["scale_factor",1.000035],PARAMETER["false_easting",200000],PARAMETER["false_northing",250000],UNIT["metre",1]]',
    bounds: [0, 0, 400000, 500000],
    unit: 'metre',
    region: 'UK',
  },

  // France
  {
    epsg: 2154,
    name: 'RGF93 v1 / Lambert-93',
    proj4:
      '+proj=lcc +lat_0=46.5 +lon_0=3 +lat_1=49 +lat_2=44 +x_0=700000 +y_0=6600000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["RGF93 v1 / Lambert-93",GEOGCS["RGF93 v1",DATUM["Reseau_Geodesique_Francais_1993_v1",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Lambert_Conformal_Conic_2SP"],PARAMETER["latitude_of_origin",46.5],PARAMETER["central_meridian",3],PARAMETER["standard_parallel_1",49],PARAMETER["standard_parallel_2",44],PARAMETER["false_easting",700000],PARAMETER["false_northing",6600000],UNIT["metre",1]]',
    bounds: [99217.1, 6049646.3, 1242435.45, 7110480.08],
    unit: 'metre',
    region: 'Europe',
  },

  // Germany
  {
    epsg: 25832,
    name: 'ETRS89 / UTM zone 32N',
    proj4: '+proj=utm +zone=32 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["ETRS89 / UTM zone 32N",GEOGCS["ETRS89",DATUM["European_Terrestrial_Reference_System_1989",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",9],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1]]',
    bounds: [265948.82, 0, 677786.36, 9329005.18],
    unit: 'metre',
    region: 'Europe',
  },
  {
    epsg: 25833,
    name: 'ETRS89 / UTM zone 33N',
    proj4: '+proj=utm +zone=33 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["ETRS89 / UTM zone 33N",GEOGCS["ETRS89",DATUM["European_Terrestrial_Reference_System_1989",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",15],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1]]',
    bounds: [166021.44, 0, 833978.56, 9329005.18],
    unit: 'metre',
    region: 'Europe',
  },

  // Netherlands
  {
    epsg: 28992,
    name: 'Amersfoort / RD New',
    proj4:
      '+proj=sterea +lat_0=52.1561605555556 +lon_0=5.38763888888889 +k=0.9999079 +x_0=155000 +y_0=463000 +ellps=bessel +towgs84=565.4171,50.3319,465.5524,1.9342,-1.6677,9.1019,4.0725 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["Amersfoort / RD New",GEOGCS["Amersfoort",DATUM["Amersfoort",SPHEROID["Bessel 1841",6377397.155,299.1528128]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Oblique_Stereographic"],PARAMETER["latitude_of_origin",52.1561605555556],PARAMETER["central_meridian",5.38763888888889],PARAMETER["scale_factor",0.9999079],PARAMETER["false_easting",155000],PARAMETER["false_northing",463000],UNIT["metre",1]]',
    bounds: [-7000, 289000, 300000, 629000],
    unit: 'metre',
    region: 'Europe',
  },

  // Spain
  {
    epsg: 25830,
    name: 'ETRS89 / UTM zone 30N',
    proj4: '+proj=utm +zone=30 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["ETRS89 / UTM zone 30N",GEOGCS["ETRS89",DATUM["European_Terrestrial_Reference_System_1989",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",-3],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1]]',
    bounds: [166021.44, 0, 833978.56, 9329005.18],
    unit: 'metre',
    region: 'Europe',
  },

  // Switzerland
  {
    epsg: 2056,
    name: 'CH1903+ / LV95',
    proj4:
      '+proj=somerc +lat_0=46.9524055555556 +lon_0=7.43958333333333 +k_0=1 +x_0=2600000 +y_0=1200000 +ellps=bessel +towgs84=674.374,15.056,405.346,0,0,0,0 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["CH1903+ / LV95",GEOGCS["CH1903+",DATUM["CH1903+",SPHEROID["Bessel 1841",6377397.155,299.1528128]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Hotine_Oblique_Mercator_Azimuth_Center"],PARAMETER["latitude_of_center",46.9524055555556],PARAMETER["longitude_of_center",7.43958333333333],PARAMETER["azimuth",90],PARAMETER["rectified_grid_angle",90],PARAMETER["scale_factor",1],PARAMETER["false_easting",2600000],PARAMETER["false_northing",1200000],UNIT["metre",1]]',
    bounds: [2485071.58, 1075346.31, 2837119.8, 1299941.79],
    unit: 'metre',
    region: 'Europe',
  },

  // Australia
  {
    epsg: 4283,
    name: 'GDA94',
    proj4: '+proj=longlat +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs +type=crs',
    wkt: 'GEOGCS["GDA94",DATUM["Geocentric_Datum_of_Australia_1994",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]',
    bounds: [93.41, -60.55, 173.34, -8.47],
    unit: 'degree',
    region: 'Australia',
  },
  {
    epsg: 7844,
    name: 'GDA2020',
    proj4: '+proj=longlat +ellps=GRS80 +no_defs +type=crs',
    wkt: 'GEOGCS["GDA2020",DATUM["Geocentric_Datum_of_Australia_2020",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]',
    bounds: [93.41, -60.55, 173.34, -8.47],
    unit: 'degree',
    region: 'Australia',
  },
  {
    epsg: 28354,
    name: 'GDA94 / MGA zone 54',
    proj4:
      '+proj=utm +zone=54 +south +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["GDA94 / MGA zone 54",GEOGCS["GDA94",DATUM["Geocentric_Datum_of_Australia_1994",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",141],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",10000000],UNIT["metre",1]]',
    bounds: [116538.21, 5285774.53, 883461.79, 10000000],
    unit: 'metre',
    region: 'Australia',
  },

  // New Zealand
  {
    epsg: 2193,
    name: 'NZGD2000 / New Zealand Transverse Mercator 2000',
    proj4:
      '+proj=tmerc +lat_0=0 +lon_0=173 +k=0.9996 +x_0=1600000 +y_0=10000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["NZGD2000 / New Zealand Transverse Mercator 2000",GEOGCS["NZGD2000",DATUM["New_Zealand_Geodetic_Datum_2000",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",173],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",1600000],PARAMETER["false_northing",10000000],UNIT["metre",1]]',
    bounds: [1090893.84, 4748433.01, 2089158.89, 6234006.95],
    unit: 'metre',
    region: 'Oceania',
  },

  // UTM Zones (WGS84) - Northern Hemisphere
  {
    epsg: 32601,
    name: 'WGS 84 / UTM zone 1N',
    proj4: '+proj=utm +zone=1 +datum=WGS84 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["WGS 84 / UTM zone 1N",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",-177],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1]]',
    bounds: [166021.44, 0, 833978.56, 9329005.18],
    unit: 'metre',
    region: 'Global',
  },
  {
    epsg: 32610,
    name: 'WGS 84 / UTM zone 10N',
    proj4: '+proj=utm +zone=10 +datum=WGS84 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["WGS 84 / UTM zone 10N",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",-123],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1]]',
    bounds: [166021.44, 0, 833978.56, 9329005.18],
    unit: 'metre',
    region: 'USA',
  },
  {
    epsg: 32611,
    name: 'WGS 84 / UTM zone 11N',
    proj4: '+proj=utm +zone=11 +datum=WGS84 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["WGS 84 / UTM zone 11N",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",-117],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1]]',
    bounds: [166021.44, 0, 833978.56, 9329005.18],
    unit: 'metre',
    region: 'USA',
  },
  {
    epsg: 32612,
    name: 'WGS 84 / UTM zone 12N',
    proj4: '+proj=utm +zone=12 +datum=WGS84 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["WGS 84 / UTM zone 12N",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",-111],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1]]',
    bounds: [166021.44, 0, 833978.56, 9329005.18],
    unit: 'metre',
    region: 'USA',
  },
  {
    epsg: 32613,
    name: 'WGS 84 / UTM zone 13N',
    proj4: '+proj=utm +zone=13 +datum=WGS84 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["WGS 84 / UTM zone 13N",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",-105],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1]]',
    bounds: [166021.44, 0, 833978.56, 9329005.18],
    unit: 'metre',
    region: 'USA',
  },
  {
    epsg: 32614,
    name: 'WGS 84 / UTM zone 14N',
    proj4: '+proj=utm +zone=14 +datum=WGS84 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["WGS 84 / UTM zone 14N",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",-99],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1]]',
    bounds: [166021.44, 0, 833978.56, 9329005.18],
    unit: 'metre',
    region: 'USA',
  },
  {
    epsg: 32615,
    name: 'WGS 84 / UTM zone 15N',
    proj4: '+proj=utm +zone=15 +datum=WGS84 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["WGS 84 / UTM zone 15N",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",-93],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1]]',
    bounds: [166021.44, 0, 833978.56, 9329005.18],
    unit: 'metre',
    region: 'USA',
  },
  {
    epsg: 32616,
    name: 'WGS 84 / UTM zone 16N',
    proj4: '+proj=utm +zone=16 +datum=WGS84 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["WGS 84 / UTM zone 16N",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",-87],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1]]',
    bounds: [166021.44, 0, 833978.56, 9329005.18],
    unit: 'metre',
    region: 'USA',
  },
  {
    epsg: 32617,
    name: 'WGS 84 / UTM zone 17N',
    proj4: '+proj=utm +zone=17 +datum=WGS84 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["WGS 84 / UTM zone 17N",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",-81],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1]]',
    bounds: [166021.44, 0, 833978.56, 9329005.18],
    unit: 'metre',
    region: 'USA',
  },
  {
    epsg: 32618,
    name: 'WGS 84 / UTM zone 18N',
    proj4: '+proj=utm +zone=18 +datum=WGS84 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["WGS 84 / UTM zone 18N",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",-75],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1]]',
    bounds: [166021.44, 0, 833978.56, 9329005.18],
    unit: 'metre',
    region: 'USA',
  },
  {
    epsg: 32619,
    name: 'WGS 84 / UTM zone 19N',
    proj4: '+proj=utm +zone=19 +datum=WGS84 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["WGS 84 / UTM zone 19N",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",-69],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1]]',
    bounds: [166021.44, 0, 833978.56, 9329005.18],
    unit: 'metre',
    region: 'USA',
  },
  {
    epsg: 32630,
    name: 'WGS 84 / UTM zone 30N',
    proj4: '+proj=utm +zone=30 +datum=WGS84 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["WGS 84 / UTM zone 30N",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",-3],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1]]',
    bounds: [166021.44, 0, 833978.56, 9329005.18],
    unit: 'metre',
    region: 'Europe',
  },
  {
    epsg: 32631,
    name: 'WGS 84 / UTM zone 31N',
    proj4: '+proj=utm +zone=31 +datum=WGS84 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["WGS 84 / UTM zone 31N",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",3],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1]]',
    bounds: [166021.44, 0, 833978.56, 9329005.18],
    unit: 'metre',
    region: 'Europe',
  },
  {
    epsg: 32632,
    name: 'WGS 84 / UTM zone 32N',
    proj4: '+proj=utm +zone=32 +datum=WGS84 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["WGS 84 / UTM zone 32N",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",9],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1]]',
    bounds: [166021.44, 0, 833978.56, 9329005.18],
    unit: 'metre',
    region: 'Europe',
  },
  {
    epsg: 32633,
    name: 'WGS 84 / UTM zone 33N',
    proj4: '+proj=utm +zone=33 +datum=WGS84 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["WGS 84 / UTM zone 33N",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",15],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1]]',
    bounds: [166021.44, 0, 833978.56, 9329005.18],
    unit: 'metre',
    region: 'Europe',
  },
  {
    epsg: 32634,
    name: 'WGS 84 / UTM zone 34N',
    proj4: '+proj=utm +zone=34 +datum=WGS84 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["WGS 84 / UTM zone 34N",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",21],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1]]',
    bounds: [166021.44, 0, 833978.56, 9329005.18],
    unit: 'metre',
    region: 'Europe',
  },
  {
    epsg: 32635,
    name: 'WGS 84 / UTM zone 35N',
    proj4: '+proj=utm +zone=35 +datum=WGS84 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["WGS 84 / UTM zone 35N",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",27],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1]]',
    bounds: [166021.44, 0, 833978.56, 9329005.18],
    unit: 'metre',
    region: 'Europe',
  },
  {
    epsg: 32636,
    name: 'WGS 84 / UTM zone 36N',
    proj4: '+proj=utm +zone=36 +datum=WGS84 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["WGS 84 / UTM zone 36N",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",33],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1]]',
    bounds: [166021.44, 0, 833978.56, 9329005.18],
    unit: 'metre',
    region: 'Global',
  },

  // Japan
  {
    epsg: 6668,
    name: 'JGD2011',
    proj4: '+proj=longlat +ellps=GRS80 +no_defs +type=crs',
    wkt: 'GEOGCS["JGD2011",DATUM["Japanese_Geodetic_Datum_2011",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]',
    bounds: [122.38, 17.09, 157.65, 46.05],
    unit: 'degree',
    region: 'Asia',
  },
  {
    epsg: 6677,
    name: 'JGD2011 / Japan Plane Rectangular CS IX',
    proj4:
      '+proj=tmerc +lat_0=36 +lon_0=139.833333333333 +k=0.9999 +x_0=0 +y_0=0 +ellps=GRS80 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["JGD2011 / Japan Plane Rectangular CS IX",GEOGCS["JGD2011",DATUM["Japanese_Geodetic_Datum_2011",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",36],PARAMETER["central_meridian",139.833333333333],PARAMETER["scale_factor",0.9999],PARAMETER["false_easting",0],PARAMETER["false_northing",0],UNIT["metre",1]]',
    bounds: [-64065.37, -108063.23, 68173.39, 155713.11],
    unit: 'metre',
    region: 'Asia',
  },

  // China
  {
    epsg: 4490,
    name: 'CGCS2000',
    proj4: '+proj=longlat +ellps=GRS80 +no_defs +type=crs',
    wkt: 'GEOGCS["China Geodetic Coordinate System 2000",DATUM["China_2000",SPHEROID["CGCS2000",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]',
    bounds: [73.62, 3.86, 135.09, 53.56],
    unit: 'degree',
    region: 'Asia',
  },

  // India
  {
    epsg: 7755,
    name: 'WGS 84 / India NSF LCC',
    proj4:
      '+proj=lcc +lat_0=24 +lon_0=80 +lat_1=12.472944444 +lat_2=35.1728055556 +x_0=4000000 +y_0=4000000 +datum=WGS84 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["WGS 84 / India NSF LCC",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Lambert_Conformal_Conic_2SP"],PARAMETER["latitude_of_origin",24],PARAMETER["central_meridian",80],PARAMETER["standard_parallel_1",12.472944444],PARAMETER["standard_parallel_2",35.1728055556],PARAMETER["false_easting",4000000],PARAMETER["false_northing",4000000],UNIT["metre",1]]',
    bounds: [891907.61, 1400356.48, 6905844.46, 7620037.98],
    unit: 'metre',
    region: 'Asia',
  },

  // South America
  {
    epsg: 4674,
    name: 'SIRGAS 2000',
    proj4: '+proj=longlat +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs +type=crs',
    wkt: 'GEOGCS["SIRGAS 2000",DATUM["Sistema_de_Referencia_Geocentrico_para_America_del_Sur_2000",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]',
    bounds: [-122.19, -59.87, -25.28, 32.72],
    unit: 'degree',
    region: 'South America',
  },

  // Canada
  {
    epsg: 3979,
    name: 'NAD83(CSRS) / Canada Atlas Lambert',
    proj4:
      '+proj=lcc +lat_0=49 +lon_0=-95 +lat_1=49 +lat_2=77 +x_0=0 +y_0=0 +ellps=GRS80 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["NAD83(CSRS) / Canada Atlas Lambert",GEOGCS["NAD83(CSRS)",DATUM["NAD83_Canadian_Spatial_Reference_System",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Lambert_Conformal_Conic_2SP"],PARAMETER["latitude_of_origin",49],PARAMETER["central_meridian",-95],PARAMETER["standard_parallel_1",49],PARAMETER["standard_parallel_2",77],PARAMETER["false_easting",0],PARAMETER["false_northing",0],UNIT["metre",1]]',
    bounds: [-7786476.89, -1e7, 7148753.23, 1e7],
    unit: 'metre',
    region: 'North America',
  },

  // South Africa
  {
    epsg: 2048,
    name: 'Hartebeesthoek94 / Lo19',
    proj4:
      '+proj=tmerc +lat_0=0 +lon_0=19 +k=1 +x_0=0 +y_0=0 +ellps=WGS84 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs +type=crs',
    wkt: 'PROJCS["Hartebeesthoek94 / Lo19",GEOGCS["Hartebeesthoek94",DATUM["Hartebeesthoek94",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",19],PARAMETER["scale_factor",1],PARAMETER["false_easting",0],PARAMETER["false_northing",0],UNIT["metre",1]]',
    bounds: [-2715412.96, 0, 0, 10000000],
    unit: 'metre',
    region: 'Africa',
  },

  // US State Plane examples (most commonly used)
  {
    epsg: 2227,
    name: 'NAD83 / California zone 3 (ftUS)',
    proj4:
      '+proj=lcc +lat_0=36.5 +lon_0=-120.5 +lat_1=38.4333333333333 +lat_2=37.0666666666667 +x_0=2000000.0001016 +y_0=500000.0001016 +datum=NAD83 +units=us-ft +no_defs +type=crs',
    wkt: 'PROJCS["NAD83 / California zone 3 (ftUS)",GEOGCS["NAD83",DATUM["North_American_Datum_1983",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Lambert_Conformal_Conic_2SP"],PARAMETER["latitude_of_origin",36.5],PARAMETER["central_meridian",-120.5],PARAMETER["standard_parallel_1",38.4333333333333],PARAMETER["standard_parallel_2",37.0666666666667],PARAMETER["false_easting",6561666.667],PARAMETER["false_northing",1640416.667],UNIT["US survey foot",0.304800609601219]]',
    bounds: [5512713.49, 1247101.21, 7928875.8, 2750292.12],
    unit: 'foot',
    region: 'USA',
  },
  {
    epsg: 2263,
    name: 'NAD83 / New York Long Island (ftUS)',
    proj4:
      '+proj=lcc +lat_0=40.1666666666667 +lon_0=-74 +lat_1=41.0333333333333 +lat_2=40.6666666666667 +x_0=300000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs +type=crs',
    wkt: 'PROJCS["NAD83 / New York Long Island (ftUS)",GEOGCS["NAD83",DATUM["North_American_Datum_1983",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Lambert_Conformal_Conic_2SP"],PARAMETER["latitude_of_origin",40.1666666666667],PARAMETER["central_meridian",-74],PARAMETER["standard_parallel_1",41.0333333333333],PARAMETER["standard_parallel_2",40.6666666666667],PARAMETER["false_easting",984250],PARAMETER["false_northing",0],UNIT["US survey foot",0.304800609601219]]',
    bounds: [530687.77, 0, 1628808.72, 447309.95],
    unit: 'foot',
    region: 'USA',
  },
  {
    epsg: 2285,
    name: 'NAD83 / Washington North (ftUS)',
    proj4:
      '+proj=lcc +lat_0=47 +lon_0=-120.833333333333 +lat_1=48.7333333333333 +lat_2=47.5 +x_0=500000.0001016 +y_0=0 +datum=NAD83 +units=us-ft +no_defs +type=crs',
    wkt: 'PROJCS["NAD83 / Washington North (ftUS)",GEOGCS["NAD83",DATUM["North_American_Datum_1983",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Lambert_Conformal_Conic_2SP"],PARAMETER["latitude_of_origin",47],PARAMETER["central_meridian",-120.833333333333],PARAMETER["standard_parallel_1",48.7333333333333],PARAMETER["standard_parallel_2",47.5],PARAMETER["false_easting",1640416.667],PARAMETER["false_northing",0],UNIT["US survey foot",0.304800609601219]]',
    bounds: [364689.16, 0, 2951606.69, 735577.33],
    unit: 'foot',
    region: 'USA',
  },
]

/**
 * Generate a WGS84 UTM zone definition
 */
function generateUTMZone(zone: number, isNorth: boolean): CRSDefinition {
  const epsg = isNorth ? 32600 + zone : 32700 + zone
  const centralMeridian = -183 + zone * 6
  const hemisphere = isNorth ? 'N' : 'S'
  const falseNorthing = isNorth ? 0 : 10000000

  return {
    epsg,
    name: `WGS 84 / UTM zone ${zone}${hemisphere}`,
    proj4: `+proj=utm +zone=${zone}${isNorth ? '' : ' +south'} +datum=WGS84 +units=m +no_defs +type=crs`,
    wkt: `PROJCS["WGS 84 / UTM zone ${zone}${hemisphere}",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",${centralMeridian}],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",${falseNorthing}],UNIT["metre",1]]`,
    bounds: [166021.44, isNorth ? 0 : 1116915.04, 833978.56, isNorth ? 9329005.18 : 10000000],
    unit: 'metre',
    region: 'Global',
  }
}

/**
 * Generate all UTM zones (1-60, N and S)
 */
function generateAllUTMZones(): CRSDefinition[] {
  const zones: CRSDefinition[] = []
  for (let zone = 1; zone <= 60; zone++) {
    zones.push(generateUTMZone(zone, true)) // North
    zones.push(generateUTMZone(zone, false)) // South
  }
  return zones
}

// Additional State Plane zones (NAD83)
const STATE_PLANE_CRS: CRSDefinition[] = [
  // Texas
  {
    epsg: 2277,
    name: 'NAD83 / Texas North Central (ftUS)',
    proj4:
      '+proj=lcc +lat_0=31.6666666666667 +lon_0=-98.5 +lat_1=33.9666666666667 +lat_2=32.1333333333333 +x_0=600000 +y_0=2000000.0001016 +datum=NAD83 +units=us-ft +no_defs +type=crs',
    wkt: 'PROJCS["NAD83 / Texas North Central (ftUS)",GEOGCS["NAD83",DATUM["North_American_Datum_1983",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Lambert_Conformal_Conic_2SP"],PARAMETER["latitude_of_origin",31.6666666666667],PARAMETER["central_meridian",-98.5],PARAMETER["standard_parallel_1",33.9666666666667],PARAMETER["standard_parallel_2",32.1333333333333],PARAMETER["false_easting",1968500],PARAMETER["false_northing",6561666.667],UNIT["US survey foot",0.304800609601219]]',
    bounds: [388986.59, 5996875.06, 2975969.17, 8498916.78],
    unit: 'foot',
    region: 'USA',
  },
  // Florida
  {
    epsg: 2236,
    name: 'NAD83 / Florida East (ftUS)',
    proj4:
      '+proj=tmerc +lat_0=24.3333333333333 +lon_0=-81 +k=0.999941177 +x_0=200000.0001016 +y_0=0 +datum=NAD83 +units=us-ft +no_defs +type=crs',
    wkt: 'PROJCS["NAD83 / Florida East (ftUS)",GEOGCS["NAD83",DATUM["North_American_Datum_1983",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",24.3333333333333],PARAMETER["central_meridian",-81],PARAMETER["scale_factor",0.999941177],PARAMETER["false_easting",656166.667],PARAMETER["false_northing",0],UNIT["US survey foot",0.304800609601219]]',
    bounds: [65616.8, 0, 984251.97, 2164698.16],
    unit: 'foot',
    region: 'USA',
  },
  // Pennsylvania
  {
    epsg: 2271,
    name: 'NAD83 / Pennsylvania North (ftUS)',
    proj4:
      '+proj=lcc +lat_0=40.1666666666667 +lon_0=-77.75 +lat_1=41.95 +lat_2=40.8833333333333 +x_0=600000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs +type=crs',
    wkt: 'PROJCS["NAD83 / Pennsylvania North (ftUS)",GEOGCS["NAD83",DATUM["North_American_Datum_1983",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Lambert_Conformal_Conic_2SP"],PARAMETER["latitude_of_origin",40.1666666666667],PARAMETER["central_meridian",-77.75],PARAMETER["standard_parallel_1",41.95],PARAMETER["standard_parallel_2",40.8833333333333],PARAMETER["false_easting",1968500],PARAMETER["false_northing",0],UNIT["US survey foot",0.304800609601219]]',
    bounds: [377296.52, 0, 2846785.35, 605577.42],
    unit: 'foot',
    region: 'USA',
  },
  // Illinois
  {
    epsg: 3435,
    name: 'NAD83 / Illinois East (ftUS)',
    proj4:
      '+proj=tmerc +lat_0=36.6666666666667 +lon_0=-88.3333333333333 +k=0.999975 +x_0=300000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs +type=crs',
    wkt: 'PROJCS["NAD83 / Illinois East (ftUS)",GEOGCS["NAD83",DATUM["North_American_Datum_1983",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",36.6666666666667],PARAMETER["central_meridian",-88.3333333333333],PARAMETER["scale_factor",0.999975],PARAMETER["false_easting",984250],PARAMETER["false_northing",0],UNIT["US survey foot",0.304800609601219]]',
    bounds: [492126.1, 0, 1312336.03, 1640418.27],
    unit: 'foot',
    region: 'USA',
  },
  // Georgia
  {
    epsg: 2239,
    name: 'NAD83 / Georgia West (ftUS)',
    proj4:
      '+proj=tmerc +lat_0=30 +lon_0=-84.1666666666667 +k=0.9999 +x_0=700000.0001016 +y_0=0 +datum=NAD83 +units=us-ft +no_defs +type=crs',
    wkt: 'PROJCS["NAD83 / Georgia West (ftUS)",GEOGCS["NAD83",DATUM["North_American_Datum_1983",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",30],PARAMETER["central_meridian",-84.1666666666667],PARAMETER["scale_factor",0.9999],PARAMETER["false_easting",2296583.333],PARAMETER["false_northing",0],UNIT["US survey foot",0.304800609601219]]',
    bounds: [1574803.79, 0, 3018373.01, 1968503.94],
    unit: 'foot',
    region: 'USA',
  },
  // Colorado
  {
    epsg: 2231,
    name: 'NAD83 / Colorado North (ftUS)',
    proj4:
      '+proj=lcc +lat_0=39.3333333333333 +lon_0=-105.5 +lat_1=40.7833333333333 +lat_2=39.7166666666667 +x_0=914401.8289 +y_0=304800.6096 +datum=NAD83 +units=us-ft +no_defs +type=crs',
    wkt: 'PROJCS["NAD83 / Colorado North (ftUS)",GEOGCS["NAD83",DATUM["North_American_Datum_1983",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Lambert_Conformal_Conic_2SP"],PARAMETER["latitude_of_origin",39.3333333333333],PARAMETER["central_meridian",-105.5],PARAMETER["standard_parallel_1",40.7833333333333],PARAMETER["standard_parallel_2",39.7166666666667],PARAMETER["false_easting",3000000],PARAMETER["false_northing",1000000],UNIT["US survey foot",0.304800609601219]]',
    bounds: [87840.88, 249018.65, 5921127.69, 1573159.97],
    unit: 'foot',
    region: 'USA',
  },
]

// Build lookup map for fast access
const CRS_BY_EPSG = new Map<number, CRSDefinition>()

// Add Tier 1 CRS
for (const crs of TIER1_CRS) {
  CRS_BY_EPSG.set(crs.epsg, crs)
}

// Add State Plane zones
for (const crs of STATE_PLANE_CRS) {
  CRS_BY_EPSG.set(crs.epsg, crs)
}

// Add all UTM zones (this adds 120 zones: 60 North + 60 South)
for (const crs of generateAllUTMZones()) {
  // Only add if not already defined (Tier 1 has some with specific regional info)
  if (!CRS_BY_EPSG.has(crs.epsg)) {
    CRS_BY_EPSG.set(crs.epsg, crs)
  }
}

/**
 * CRS Registry for managing EPSG definitions
 */
export class CRSRegistry {
  private crsMap: Map<number, CRSDefinition>

  constructor() {
    this.crsMap = new Map(CRS_BY_EPSG)
  }

  /**
   * Get CRS definition by EPSG code
   */
  get(epsg: number): CRSDefinition | undefined {
    return this.crsMap.get(epsg)
  }

  /**
   * Search CRS by name (case insensitive)
   */
  search(query: string): CRSDefinition[] {
    const lowerQuery = query.toLowerCase()
    return Array.from(this.crsMap.values()).filter((crs) =>
      crs.name.toLowerCase().includes(lowerQuery)
    )
  }

  /**
   * Get all Tier 1 CRS definitions
   */
  getAllTier1(): CRSDefinition[] {
    return Array.from(this.crsMap.values())
  }

  /**
   * Get CRS by region
   */
  getByRegion(region: string): CRSDefinition[] {
    const lowerRegion = region.toLowerCase()
    return Array.from(this.crsMap.values()).filter(
      (crs) => crs.region?.toLowerCase() === lowerRegion
    )
  }

  /**
   * Get all EPSG codes
   */
  getAllCodes(): number[] {
    return Array.from(this.crsMap.keys())
  }

  /**
   * Check if an EPSG code is available
   */
  has(epsg: number): boolean {
    return this.crsMap.has(epsg)
  }

  /**
   * Get CRS by coordinate type
   */
  getByType(type: 'geographic' | 'projected'): CRSDefinition[] {
    return Array.from(this.crsMap.values()).filter((crs) => {
      if (type === 'geographic') {
        return crs.unit === 'degree'
      }
      return crs.unit === 'metre' || crs.unit === 'foot'
    })
  }

  /**
   * Lazy load additional CRS definitions by region
   * This is a placeholder for future regional packs that can be loaded on demand
   *
   * @param region - Region name (e.g., 'UK', 'Europe', 'USA', 'Australia')
   * @returns Promise that resolves when the region is loaded
   */
  async loadRegion(region: string): Promise<void> {
    // Currently all CRS are bundled. This method exists for future lazy loading:
    // - Regional packs could be loaded from separate chunks
    // - Additional CRS definitions could be fetched from epsg.io
    // For now, all regions are pre-loaded via Tier 1 + dynamic UTM generation

    // Log for debugging (in development)
    if (import.meta.env?.DEV) {
      console.debug(`[CRSRegistry] loadRegion('${region}') - all CRS already bundled`)
    }

    return Promise.resolve()
  }

  /**
   * Load a specific EPSG code from external source (epsg.io)
   * Placeholder for future implementation
   *
   * @param epsg - EPSG code to load
   * @returns CRS definition or undefined if not found
   */
  async loadByCode(epsg: number): Promise<CRSDefinition | undefined> {
    // Check if already loaded
    if (this.crsMap.has(epsg)) {
      return this.crsMap.get(epsg)
    }

    // In the future, this could fetch from epsg.io:
    // const response = await fetch(`https://epsg.io/${epsg}.json`)
    // const data = await response.json()
    // Convert to CRSDefinition and cache

    // For now, return undefined for unknown codes
    return undefined
  }
}

// Singleton registry instance
let registryInstance: CRSRegistry | null = null

/**
 * Get the CRS registry singleton
 */
export function getRegistry(): CRSRegistry {
  if (!registryInstance) {
    registryInstance = new CRSRegistry()
  }
  return registryInstance
}

/**
 * Get CRS definition by EPSG code (convenience function)
 */
export function getCRSDefinition(epsg: number): CRSDefinition | undefined {
  return getRegistry().get(epsg)
}

/**
 * Check if EPSG code is valid/known
 */
export function isValidEPSG(epsg: number): boolean {
  return getRegistry().has(epsg)
}

/**
 * Region bounding boxes for geographic coordinate inference
 * [minLon, minLat, maxLon, maxLat]
 */
const REGION_BOUNDS: Record<string, [number, number, number, number]> = {
  UK: [-8, 49, 2, 61], // British Isles
  Europe: [-10, 35, 40, 72], // Continental Europe
  USA: [-125, 24, -66, 50], // Continental USA
  Australia: [112, -44, 154, -10],
  'North America': [-170, 15, -50, 72],
  'South America': [-82, -56, -34, 12],
  Africa: [-18, -35, 52, 37],
  Asia: [40, -10, 180, 80],
  Oceania: [110, -50, 180, 0],
}

/**
 * Infer region from geographic coordinates (lon, lat)
 * Returns the most specific region that contains the coordinates
 *
 * @param lon - Longitude in degrees
 * @param lat - Latitude in degrees
 * @returns Region name or 'Global' if no specific region matches
 */
export function inferRegionFromCoordinates(lon: number, lat: number): string {
  // Check UK first (more specific than Europe)
  if (isInBounds(lon, lat, REGION_BOUNDS.UK)) {
    return 'UK'
  }

  // Check USA before North America (more specific)
  if (isInBounds(lon, lat, REGION_BOUNDS.USA)) {
    return 'USA'
  }

  // Check Australia
  if (isInBounds(lon, lat, REGION_BOUNDS.Australia)) {
    return 'Australia'
  }

  // Check Europe
  if (isInBounds(lon, lat, REGION_BOUNDS.Europe)) {
    return 'Europe'
  }

  // Check other regions
  if (isInBounds(lon, lat, REGION_BOUNDS['North America'])) {
    return 'North America'
  }

  if (isInBounds(lon, lat, REGION_BOUNDS['South America'])) {
    return 'South America'
  }

  if (isInBounds(lon, lat, REGION_BOUNDS.Africa)) {
    return 'Africa'
  }

  if (isInBounds(lon, lat, REGION_BOUNDS.Asia)) {
    return 'Asia'
  }

  if (isInBounds(lon, lat, REGION_BOUNDS.Oceania)) {
    return 'Oceania'
  }

  return 'Global'
}

/**
 * Check if coordinates are within bounds
 */
function isInBounds(lon: number, lat: number, bounds: [number, number, number, number]): boolean {
  const [minLon, minLat, maxLon, maxLat] = bounds
  return lon >= minLon && lon <= maxLon && lat >= minLat && lat <= maxLat
}

/**
 * Score a CRS based on how close a centroid is to the CRS bounds center
 * Returns 0-100 score where higher means better fit
 *
 * @param epsg - EPSG code of the CRS to score
 * @param centroid - [x, y] centroid of the data
 * @returns Score from 0 (no match) to 100 (perfect center match)
 */
export function scoreCRSByCentroid(epsg: number, centroid: [number, number]): number {
  const crs = getCRSDefinition(epsg)
  if (!crs) return 0

  const [minX, minY, maxX, maxY] = crs.bounds
  const [cx, cy] = centroid

  // Check if centroid is within CRS bounds
  if (cx < minX || cx > maxX || cy < minY || cy > maxY) {
    return 0
  }

  // Calculate CRS bounds center
  const crsCenterX = (minX + maxX) / 2
  const crsCenterY = (minY + maxY) / 2

  // Calculate distance from centroid to CRS center (normalized by bounds size)
  const boundsWidth = maxX - minX
  const boundsHeight = maxY - minY

  // Avoid division by zero
  if (boundsWidth === 0 || boundsHeight === 0) return 50

  // Normalized distance (0 = at center, 1 = at edge)
  const normalizedDistX = Math.abs(cx - crsCenterX) / (boundsWidth / 2)
  const normalizedDistY = Math.abs(cy - crsCenterY) / (boundsHeight / 2)
  const normalizedDist = Math.sqrt(normalizedDistX ** 2 + normalizedDistY ** 2) / Math.sqrt(2)

  // Convert to score (100 at center, approaches 0 at edges)
  // Use exponential decay for smoother scoring
  const score = Math.max(0, Math.min(100, Math.round(100 * (1 - normalizedDist))))

  return score
}
