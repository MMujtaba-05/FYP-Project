// Official contact details shown on the "Contact City Hall" page.
// Fill these in with the Municipal Corporation's real details; empty values are hidden.
const CITY_HALL = {
  name: 'Municipal Corporation Mirpur',
  address: 'Mirpur, Azad Jammu & Kashmir, Pakistan',
  phone: '', // e.g. '+92 5827 000000'
  email: '', // e.g. 'info@mcmirpur.gov.pk'
  officeHours: [
    { days: 'Monday – Thursday', hours: '9:00 AM – 4:00 PM' },
    { days: 'Friday', hours: '9:00 AM – 12:30 PM' },
    { days: 'Saturday – Sunday', hours: 'Closed (use the online portal)' },
  ],
  // Map marker position — city centre (Chowk Shaheedan) until the exact office location is set
  location: [33.14903, 73.74856],
  locationLabel: 'Mirpur city centre',
};

export default CITY_HALL;
