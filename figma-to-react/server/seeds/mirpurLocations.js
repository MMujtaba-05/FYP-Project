// Real locations in Mirpur city, Azad Jammu & Kashmir for the demo tickets.
// Every point was reverse-geocoded against OpenStreetMap (on a road / built-up area, inside CITY_BOUNDS).
const { zoneForLatLng } = require('../utils/geo');

const loc = (title, location, lat, lng) => ({
  title,
  location,
  coordinates: { lat: String(lat), lng: String(lng) },
  municipalZone: zoneForLatLng(lat, lng),
});

const TICKET_LOCATIONS = {
  // Original demo tickets
  'MCM-92831': loc('Broken Street Light - Sector B-4', 'Sector B-4, Park Avenue Entrance, Mirpur', 33.146, 73.7285),
  'MCM-92832': loc('Sewerage Overflow - Sector C-4', 'Sector C-4, Street 12, Mirpur', 33.154, 73.758),
  'MIR-8842': loc('Solid Waste Heap - Sector D-4', 'Sector D-4, Block C Intersection, Mirpur', 33.138, 73.728),
  'MIR-8839': loc('Streetlight Pole Short-Circuit - Sector E-1', 'Housing Colony, Sector E-1, Mirpur', 33.154, 73.768),
  'MIR-8835': loc('Pothole on Mirpur Highway near Stadium', 'Mirpur Highway, Sector D-4 (Quaid-e-Azam Stadium side), Mirpur', 33.144, 73.7468),
  'MCM-9921': loc('Water Main Burst - Akbar Road', 'Akbar Road, Sabzi Mandi, Mirpur', 33.154, 73.729),
  'MCM-92840': loc('Broken Manhole Cover - Chowk Shaheedan', 'Chowk Shaheedan, Puranni Hattian, Mirpur', 33.1492, 73.749),
  'MCM-92841': loc('Garbage Dump Overflow - Sector F-1', 'Sector F-1, Near Commercial Market, Mirpur', 33.13, 73.752),
  'MCM-92842': loc('Faulty Street Light - Sector F-2', 'Sector F-2, Park Lane Avenue, Mirpur', 33.138, 73.738),
  'MCM-92843': loc('Huge Pothole - Mirpur Bypass', 'Mirpur Bypass, Chitterpari, Mirpur', 33.162, 73.73),
  'MCM-92844': loc('Water Pipeline Fracture - Sector C-4 Park', 'Sector C-4, Family Park Grounds, Mirpur', 33.162, 73.758),
  'MCM-92845': loc('Construction Debris Dumping - Sector E-2', 'Sector E-2, Shopping Arcade Back Alley, Mirpur', 33.146, 73.758),

  // Additional demo tickets (3 per category)
  'MCM-92846': loc('Street Light Pole Bent After Storm - Sector C-1', 'Sector C-1, DHQ Hospital Road, Mirpur', 33.1505, 73.752),
  'MCM-92847': loc('Street Light Pole Knocked Down - Allama Iqbal Road', 'Allama Iqbal Road, Sector D-1, Mirpur', 33.15, 73.7445),
  'MCM-92848': loc('Vehicle-Damaged Light Pole - Sector E-2', 'E/2 Street, Sector E-2, Mirpur', 33.141, 73.762),
  'MCM-92849': loc('Blocked Drain Waterlogging - Sabzi Mandi', 'Sabzi Mandi Main Road, Mirpur', 33.1545, 73.7395),
  'MCM-92850': loc('Choked Nala Full of Plastic - Sector G-1', 'Sector G-1 Nala, Mirpur', 33.135, 73.77),
  'MCM-92851': loc('Open Sewer Drain Leakage - Sector A-1', 'Sector A-1, Street 4, Mirpur', 33.1525, 73.7465),
  'MCM-92852': loc('Garbage Being Burnt - Mirpur Bypass', 'Mirpur Bypass, Chitterpari, Mirpur', 33.168, 73.742),
  'MCM-92853': loc('Uncollected Waste in Market Lane - Sector C-2', 'Haul Road Market Lane, Sector C-2, Mirpur', 33.1445, 73.755),
  'MCM-92854': loc('Overflowing Bins at Bus Stand - Sabzi Mandi', 'General Bus Stand, Sabzi Mandi, Mirpur', 33.1565, 73.7385),
  'MCM-92855': loc('Road Edge Collapse - Mirpur Bypass', 'Mirpur Bypass near Chitterpari Bridge, Mirpur', 33.158, 73.766),
  'MCM-92856': loc('Badly Cracked Road - Sector F-2', 'Sector F-2, Main Street, Mirpur', 33.137, 73.735),
  'MCM-92857': loc('Waterlogged Potholes - Sector F-1 South', 'Sector F-1 (South), Jatlan Road Link, Mirpur', 33.125, 73.745),
  // Added reports (one new + one in-progress task per worker)
  'MCM-92858': loc('Broken Drain Cover - Mian Muhammad Road', 'Mian Muhammad Road, Sector B-2, Mirpur', 33.1445, 73.733),
  'MCM-92859': loc('Cracked Manhole Cover - Allama Iqbal Road', 'Allama Iqbal Road Service Lane, Sector D-1, Mirpur', 33.1478, 73.7428),
  'MCM-92860': loc('Row of Dead Street Lights - Kotli Road', 'Kotli Road, Sector C-3, Mirpur', 33.1585, 73.761),
  'MCM-92861': loc('Blinking Light Pole - Nangi Road', 'Nangi Road Dispensary, Sector F-3, Mirpur', 33.133, 73.744),
  'MCM-92862': loc('Corroded Leaning Pole - Cantt Road', 'Cantt Road, Sector A-4, Mirpur', 33.1555, 73.752),
  'MCM-92863': loc('Smashed Lantern - New City Roundabout', 'New City Roundabout, Sector G-3, Mirpur', 33.13, 73.77),
  'MCM-92864': loc('Unemptied Market Bin - Sector D-2', 'Main Market Back Lane, Sector D-2, Mirpur', 33.142, 73.735),
  'MCM-92865': loc('Waste Heap by Nala - Hospital Road', 'Hospital Road Nala, Sector C-2, Mirpur', 33.147, 73.756),
  'MCM-92866': loc('Unswept Back Alley - Dhangri Road', 'Dhangri Road Back Alley, Sector E-1, Mirpur', 33.152, 73.77),
  'MCM-92867': loc('Overflowing Container - Kashmir Market', 'Kashmir Market, Sector F-1, Mirpur', 33.132, 73.756),
  'MCM-92868': loc('Debris at Ghazi Chowk - Sector B-1', 'Ghazi Chowk, Sector B-1, Mirpur', 33.15, 73.737),
  'MCM-92869': loc('Deep Potholes - Islamgarh Road', 'Islamgarh Road, Sector C-5, Mirpur', 33.16, 73.75),
  'MCM-92870': loc('Cracked Road Surface - Pul Manda Link', 'Pul Manda Link, Sector B-3, Mirpur', 33.141, 73.723),
  'MCM-92871': loc('Washed-out Road Edge - Jarikas Road', 'Jarikas Road Culvert, Sector X-1, Mirpur', 33.118, 73.755),
  'MCM-92872': loc('Burning Waste Plot - Kalyal Road', 'Kalyal Road, Sector D-3, Mirpur', 33.136, 73.742),
};

module.exports = { TICKET_LOCATIONS, zoneForLatLng };
