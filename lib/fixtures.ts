// Sample data for LANDLOG_FIXTURES=1 (local development and screenshots only).
// The wording is illustrative, not real NPS text.

import type { AlertRow, ParkRow } from '@/lib/alert-rows'

export const PARKS: ParkRow[] = [
  { id: 'p-acad', park_code: 'acad', name: 'Acadia National Park', designation: 'National Park' },
  { id: 'p-grca', park_code: 'grca', name: 'Grand Canyon National Park', designation: 'National Park' },
  { id: 'p-lavo', park_code: 'lavo', name: 'Lassen Volcanic National Park', designation: 'National Park' },
  { id: 'p-mora', park_code: 'mora', name: 'Mount Rainier National Park', designation: 'National Park' },
  { id: 'p-stli', park_code: 'stli', name: 'Statue of Liberty National Monument', designation: 'National Monument' },
  { id: 'p-gett', park_code: 'gett', name: 'Gettysburg National Military Park', designation: 'National Military Park' },
  { id: 'p-yose', park_code: 'yose', name: 'Yosemite National Park', designation: 'National Park' },
  { id: 'p-blri', park_code: 'blri', name: 'Blue Ridge Parkway', designation: 'Parkway' },
]

let n = 0
function row(
  park: string,
  alert: string,
  fetched: string,
  title: string,
  description: string,
  category: string,
  npsDate: string,
  active = true
): AlertRow {
  n++
  return {
    id: `r${String(n).padStart(4, '0')}`,
    park_id: `p-${park}`,
    nps_alert_id: alert,
    title,
    description,
    category,
    url: `https://www.nps.gov/${park}/planyourvisit/conditions.htm`,
    last_updated_by_nps: `${npsDate}T00:00:00`,
    fetched_at: fetched,
    is_active: active,
  }
}

const PARADISE_1 =
  'The road from Longmire to Paradise is open from 9 a.m. to 5 p.m. daily, weather permitting. All vehicles must carry tire chains. The gate at Longmire closes to uphill traffic at 4 p.m.'
const PARADISE_2 =
  'The road from Longmire to Paradise is open from 9 a.m. to 5 p.m. daily, weather permitting. All vehicles must carry tire chains. The gate at Longmire closes to uphill traffic at 3:30 p.m. Check the road status line before you leave.'
const PARADISE_3 =
  'The road from Longmire to Paradise is closed today because of heavy snowfall and limited plowing staff. All vehicles must carry tire chains when the road reopens. Check the road status line before you leave.'

export const ALERT_ROWS: AlertRow[] = [
  row('mora', 'a-paradise', '2026-11-02T17:15:04Z', 'Paradise Road: winter hours', PARADISE_1, 'Caution', '2026-11-02'),
  row('mora', 'a-paradise', '2026-11-20T15:45:10Z', 'Paradise Road: winter hours', PARADISE_1, 'Caution', '2026-11-20'),
  row('mora', 'a-paradise', '2026-12-04T21:30:22Z', 'Paradise Road: winter hours', PARADISE_2, 'Caution', '2026-12-04'),
  row('mora', 'a-paradise', '2026-12-12T16:00:41Z', 'Paradise Road closed for snow', PARADISE_3, 'Park Closure', '2026-12-12'),
  row('mora', 'a-carbon', '2026-10-15T19:00:00Z', 'Carbon River Road washout', 'The Carbon River Road is closed to vehicles beyond the entrance. Hikers and cyclists may continue on the old road bed.', 'Park Closure', '2026-10-15'),
  row('mora', 'a-mowich', '2026-09-30T18:15:00Z', 'Mowich Lake Road closed for the season', 'Mowich Lake Road has closed for the season. It is expected to reopen in early July.', 'Information', '2026-09-30'),
  row('mora', 'a-sunrise', '2026-07-01T16:30:00Z', 'Sunrise Road open', 'Sunrise Road is open for the summer season. Expect delays for construction near White River.', 'Information', '2026-07-01', false),
  row('yose', '66925B3A-390A-40B0-AEBE-D4EB6D5A0528', '2026-11-14T20:15:00Z', 'Tioga Road closed', 'Tioga Road (Highway 120 through the park) is closed for the season because of snow.', 'Park Closure', '2026-11-14'),
  row('yose', 'a-rockfall', '2026-12-09T18:45:00Z', 'Rockfall near Half Dome Village', 'A rockfall occurred above Half Dome Village. Some trails nearby are closed while geologists assess the area.', 'Danger', '2026-12-09'),
  row('yose', 'a-rockfall', '2026-12-11T15:30:00Z', 'Rockfall near Half Dome Village', 'A rockfall occurred above Half Dome Village. The Mist Trail remains closed while geologists assess the area. Other trails have reopened.', 'Danger', '2026-12-11'),
  row('yose', 'a-chains', '2026-12-13T14:00:00Z', 'Tire chains may be required', 'Chain controls may be in effect on all park roads. Carry chains in every vehicle.', 'Caution', '2026-12-13'),
  row('grca', 'a-northrim', '2026-10-16T15:00:00Z', 'North Rim closed for winter', 'The North Rim is closed to vehicles for the winter. Highway 67 reopens May 15.', 'Park Closure', '2026-10-16'),
  row('grca', 'a-water', '2026-12-01T22:00:00Z', 'Water pipeline break: limited water on corridor trails', 'Because of a break in the Transcanyon Waterline, water is not available at Havasupai Gardens. Carry all the water you need.', 'Danger', '2026-12-01'),
  row('grca', 'a-water', '2026-12-08T17:15:00Z', 'Water pipeline break: limited water on corridor trails', 'Because of a break in the Transcanyon Waterline, water is not available at Havasupai Gardens. Carry all the water you need.', 'Danger', '2026-12-08'),
  row('lavo', 'a-hwy89', '2026-11-05T19:30:00Z', 'Highway 89 closed through the park', 'The main park highway is closed between the Southwest and Manzanita Lake areas for the winter.', 'Park Closure', '2026-11-05'),
  row('acad', 'a-cadillac', '2026-12-01T13:00:00Z', 'Cadillac Summit Road closed', 'Cadillac Summit Road is closed to vehicles from December 1 to April 14.', 'Park Closure', '2026-12-01'),
  row('acad', 'a-loop', '2026-12-01T13:00:00Z', 'Park Loop Road seasonal closure', 'Most of the Park Loop Road is closed to vehicles for the winter. Ocean Drive remains open.', 'Information', '2026-12-01'),
  row('stli', 'a-ferry', '2026-12-10T14:30:00Z', 'Ferry schedule reduced', 'Ferries depart every 45 minutes because of reduced staffing.', 'Information', '2026-12-10'),
  row('gett', 'a-tower', '2026-08-20T13:15:00Z', 'Observation tower closed for repairs', 'The Culp’s Hill observation tower is closed for structural repairs.', 'Caution', '2026-08-20', false),
  row('blri', 'a-helene', '2026-10-01T16:00:00Z', 'Parkway closures from storm damage', 'Multiple sections of the Parkway remain closed because of storm damage. Do not enter closed sections.', 'Park Closure', '2026-10-01'),
  row('blri', 'a-helene', '2026-12-13T15:20:00Z', 'Parkway closures from storm damage', 'Multiple sections of the Parkway remain closed because of storm damage. Sections between mileposts 305 and 316 have reopened. Do not enter closed sections.', 'Park Closure', '2026-12-13'),
]
