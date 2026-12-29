# Data

## KFWS20250304_110319_V06.gz

A squall line west of Dallas on March 4, 2025, 11:03 UTC, seen by the radar KFWS. National Weather Service, NOAA, public domain.

It is the scan `2025/03/04/KFWS/KFWS20250304_110319_V06` of the NEXRAD archive in the same format, Level II with message 31, made smaller from 18 to 4.6 MB: it has reflectivity and velocity of all 14 beams, without the repeated turns of the antenna and without the other products.

## borders.bin.gz

State and county lines of the U.S. Census Bureau, public domain, taken from [us-atlas](https://github.com/topojson/us-atlas) and simplified to 250 m.

Packed with gzip, all numbers are little endian: the number of lines and of places (32 bit). For each line its first longitude and latitude in thousandths of a degree (32 bit), then for each line its kind, 1 for a state line or a coast, and its number of places (16 bit). Then the steps from place to place, first all longitudes, then all latitudes (16 bit). `src/map.ts` reads the file.

## cities.csv

Latitude, longitude and name, the largest city first, from the populated places of [Natural Earth](https://www.naturalearthdata.com/), public domain.
