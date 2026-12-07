/* eslint-disable no-console */
// Seeds MongoDB with realistic demo data for Mirpur city, AJK.
//  - every ticket has a genuine, issue-matched photograph (uploads/seed, CC-licensed — see uploads/seed/CREDITS.json)
//  - every ticket is pinned at a real OpenStreetMap location inside the city limits
//  - audit timelines use real timestamps relative to the time you run the seed
// Usage:  npm run seed               (wipes users, tickets, notifications, support requests, then reseeds)
//         npm run seed -- --destroy  (wipes only)
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const mongoose = require('mongoose');
const User = require('../models/User');
const Ticket = require('../models/Ticket');
const Notification = require('../models/Notification');
const SupportRequest = require('../models/SupportRequest');
const { initialsOf, formatReportedDate } = require('../utils/serializers');
const { templateFor } = require('../utils/gear');
const { DEPOT } = require('../utils/geo');
const { legacyLevel } = require('../utils/priority');
const { TICKET_LOCATIONS } = require('./mirpurLocations');

const PASSWORDS = { admin: 'admin123', worker: 'worker123', citizen: 'citizen123' };
const HOUR = 3600 * 1000;
const NOW = Date.now();
const photo = (name) => `/uploads/seed/${name}.jpg`;

const ADMIN = { name: 'Mirpur Council Admin', email: 'admin@mcmirpur.gov.pk', phone: '+92 5827 442211', title: 'Administrator', area: 'MCM Head Office, Sector F-1' };

// Approved field workers — exactly 10, all on shift, spread over the four departments:
// Plumbing (Sewerage & Water) 2 · Electrical 3 · Sanitation 3 · Road Works (Public Works) 2.
// "near" = last shared GPS position (for nearest-worker dispatch)
const WORKERS = [
  { name: 'Ahmed Raza', email: 'ahmed.raza@mcmirpur.gov.pk', phone: '+92 301 5558822', cnic: '81302-4455667-1', employeeId: 'MIR-2001', department: 'Plumbing', specialty: 'SEWERAGE', roleLabel: 'LEAD TECHNICIAN', title: 'Lead Technician', near: [33.1528, 73.7561] },
  { name: 'Maria J.', email: 'maria.j@mcmirpur.gov.pk', phone: '+92 302 4411223', cnic: '81302-4411223-2', employeeId: 'MIR-2002', department: 'Plumbing', specialty: 'SEWERAGE', roleLabel: 'PLUMBING TECHNICIAN', near: [33.1471, 73.7402] },
  { name: 'Tariq Ahmed', email: 'tariq.ahmed@mcmirpur.gov.pk', phone: '+92 300 9988771', cnic: '81302-9988771-3', employeeId: 'MIR-2005', department: 'Electrical', specialty: 'STREET LIGHT', roleLabel: 'ELECTRICAL SPECIALIST', near: [33.1532, 73.7662] },
  { name: 'Sara Iqbal', email: 'sara.iqbal@mcmirpur.gov.pk', phone: '+92 305 7766554', cnic: '81302-7766554-4', employeeId: 'MIR-0021', department: 'Electrical', specialty: 'STREET LIGHT', roleLabel: 'ELECTRICIAN', near: [33.1391, 73.7389] },
  { name: 'Bilal Hussain', email: 'bilal.hussain@mcmirpur.gov.pk', phone: '+92 343 5512678', cnic: '81302-6612345-3', employeeId: 'MIR-2011', department: 'Electrical', specialty: 'STREET LIGHT', roleLabel: 'LINEMAN', near: [33.1488, 73.7479] },
  { name: 'Raja Naveed', email: 'raja.naveed@mcmirpur.gov.pk', phone: '+92 345 7788990', cnic: '81302-7788990-5', employeeId: 'MIR-2003', department: 'Sanitation', specialty: 'GARBAGE', roleLabel: 'SANITATION CREW', near: [33.1352, 73.7499] },
  { name: 'Sana Malik', email: 'sana.malik@mcmirpur.gov.pk', phone: '+92 311 2233445', cnic: '81302-2233445-6', employeeId: 'MIR-2006', department: 'Sanitation', specialty: 'GARBAGE', roleLabel: 'SANITATION LEAD', near: [33.1449, 73.7541] },
  { name: 'Ahmed Hassan', email: 'ahmed.hassan@mcmirpur.gov.pk', phone: '+92 312 4455661', cnic: '81302-4455661-7', employeeId: 'MIR-8829', department: 'Sanitation', specialty: 'GARBAGE', roleLabel: 'SANITATION CREW', near: [33.1335, 73.7545] },
  { name: 'Saima Batool', email: 'saima.batool@mcmirpur.gov.pk', phone: '+92 333 1122334', cnic: '81302-1122334-8', employeeId: 'MIR-2004', department: 'Road Works', specialty: 'ROAD REPAIR', roleLabel: 'ROAD WORKS SUPERVISOR', title: 'Road Works Supervisor', near: [33.1598, 73.7489] },
  { name: 'Zubair Khan', email: 'zubair.khan@mcmirpur.gov.pk', phone: '+92 321 6677889', cnic: '81302-6677889-9', employeeId: 'MIR-2007', department: 'Road Works', specialty: 'ROAD REPAIR', roleLabel: 'HEAVY WORKS', near: [33.1611, 73.7315] },
];

// Pending field-worker applications (registered through "Create account → Field Worker")
const APPLICANTS = [
  { name: 'Arshad Mehmood', email: 'arshad.mehmood@example.com', cnic: '37405-1234567-1', phone: '+92 300 1234567', area: 'Sector F-1', specialty: 'SEWERAGE', department: 'Plumbing', roleLabel: 'PLUMBING SPECIALIST', hoursAgo: 2 },
  { name: 'Zahid Qureshi', email: 'zahid.qureshi@example.com', cnic: '37405-9876543-2', phone: '+92 312 5556789', area: 'Sector C-4', specialty: 'STREET LIGHT', department: 'Electrical', roleLabel: 'ELECTRICAL SPECIALIST', hoursAgo: 5 },
  { name: 'Mohammad Imran', email: 'mohammad.imran@example.com', cnic: '37101-4433221-5', phone: '+92 333 4445556', area: 'Chitterpari', specialty: 'ROAD REPAIR', department: 'Road Works', roleLabel: 'HEAVY WORKS', hoursAgo: 26 },
  // +3 additional applicants
  { name: 'Faisal Mehmood', email: 'faisal.mehmood@example.com', cnic: '81302-5566778-9', phone: '+92 344 6677001', area: 'Sector D-1', specialty: 'SEWERAGE', department: 'Plumbing', roleLabel: 'PLUMBING SPECIALIST', hoursAgo: 1 },
  { name: 'Usman Ghani', email: 'usman.ghani@example.com', cnic: '81302-9988776-3', phone: '+92 301 8899002', area: 'Sabzi Mandi', specialty: 'GARBAGE', department: 'Sanitation', roleLabel: 'SANITATION CREW', hoursAgo: 9 },
  { name: 'Shahid Iqbal', email: 'shahid.iqbal@example.com', cnic: '81302-2211009-1', phone: '+92 355 1200345', area: 'Sector E-2', specialty: 'STREET LIGHT', department: 'Electrical', roleLabel: 'ELECTRICAL SPECIALIST', hoursAgo: 50 },
];

// Citizens — exactly 10, each with at least two reports (see TICKETS). Primary demo account first.
const CITIZENS = [
  { name: 'Arsalan Khan', email: 'arsalan.khan@example.com', phone: '+92 345 9988776', cnic: '81302-5555555-5', area: 'Sector B-4' },
  { name: 'Hina Rafiq', email: 'hina.rafiq@example.com', phone: '+92 300 5544332', cnic: '81302-3344556-2', area: 'Sector C-2' },
  { name: 'Noman Akhtar', email: 'noman.akhtar@example.com', phone: '+92 341 2299887', cnic: '81302-8877665-1', area: 'Sabzi Mandi' },
  { name: 'Sadia Parveen', email: 'sadia.parveen@example.com', phone: '+92 332 7788123', cnic: '81302-6655443-4', area: 'Sector F-1' },
  { name: 'Fatima Ahmed', email: 'fatima.ahmed@example.com', phone: '+92 300 4433221', cnic: '81302-1212121-2', area: 'Sector C-4' },
  { name: 'Adnan Jamil', email: 'adnan.jamil@example.com', phone: '+92 345 2211334', cnic: '81302-3434343-3', area: 'Chitterpari' },
  { name: 'Bilal Butt', email: 'bilal.butt@example.com', phone: '+92 333 9090901', cnic: '81302-5656565-5', area: 'Sector A-4' },
  { name: 'Zainab Hassan', email: 'zainab.hassan@example.com', phone: '+92 311 7878781', cnic: '81302-7878787-6', area: 'Sector D-4' },
  { name: 'Maria Siddiqui', email: 'maria.siddiqui@example.com', phone: '+92 302 6565651', cnic: '81302-9898989-8', area: 'Sector F-2' },
  { name: 'Ayesha Malik', email: 'ayesha.malik@example.com', phone: '+92 321 4545451', cnic: '81302-2323232-4', area: 'Sector B-2' },
];

// ----------------------------------------------------------------------------------------------
// Timeline helpers. `h` = hours after filing; { ago } = hours before now.
// ----------------------------------------------------------------------------------------------
const filed = (desc = 'Complaint registered by citizen with photo and GPS pin. Municipal Division is reviewing incident details.') => [0, 'system', 'Report Filed', desc];
const assigned = (h, w) => [h, 'system', `Assigned to ${w}`, `Admin dispatched ticket to technician ${w} in the field.`];
const started = (h, w, m) => [h, 'worker', 'Work Session Started', `${w} started the repair. GPS check-in confirmed on site (${m} m from the incident pin).`];
const proof = (h, w, m) => [h, 'worker', 'After-Work Photo Uploaded', `${w} submitted verification photos (GPS verified on site (${m} m from pin); photo time synchronized). Please review and confirm the repair.`];
const confirmed = (h, r, fb) => [h, 'citizen', 'Citizen Confirmed Resolution', `Rating: ${r}/5 Stars. Feedback: "${fb}"`];

// Small offset (metres) north-east of a point — used for realistic on-site GPS fixes
const offset = (lat, lng, m) => ({ lat: +(lat + m / 111320).toFixed(6), lng: +(lng + m / (111320 * Math.cos((lat * Math.PI) / 180))).toFixed(6) });

const TICKETS = [
  // ---------------- STREET LIGHT ----------------
  { id: 'MCM-92831', category: 'STREET LIGHT', status: 'AWAITING VERIFICATION', citizen: 'Arsalan Khan', worker: 'Sara Iqbal', daysAgo: 6, upvotes: 89,
    before: 'sl-smashed-lantern', after: 'sl-after-lit-street',
    description: 'The street light at the Park Avenue entrance has a smashed lamp head and has not worked for three nights. The corner by the children\'s park is pitch dark after Maghrib and people are avoiding it.',
    story: [filed(), assigned(5, 'Sara Iqbal'), started({ ago: 30 }, 'Sara Iqbal', 18), proof({ ago: 27 }, 'Sara Iqbal', 22)],
    proofM: 22 },
  { id: 'MIR-8839', category: 'STREET LIGHT', status: 'HELP PENDING', citizen: 'Fatima Ahmed', worker: 'Tariq Ahmed', daysAgo: 4, upvotes: 28,
    before: 'sl-exposed-wiring',
    description: 'The access cover at the base of the light pole is missing and live wires are exposed. Sparks were seen during last night\'s rain — children from the colony play right next to it.',
    story: [filed(), assigned(2, 'Tariq Ahmed'), started({ ago: 7 }, 'Tariq Ahmed', 14)],
    escalation: { type: 'assistance', category: 'specialist', resource: 'AJK Electricity Dept. lineman to isolate the feeder', quantity: 1, urgency: 'high', reason: 'Pole is fed from the 11 kV feeder and the supply cannot be isolated from the pole box; a utility lineman must cut supply before re-wiring.', agoH: 6 } },
  { id: 'MCM-92842', category: 'STREET LIGHT', status: 'IN PROGRESS', citizen: 'Maria Siddiqui', worker: 'Sara Iqbal', daysAgo: 3, upvotes: 12,
    before: 'sl-lamp-off-dusk',
    description: 'The street light at the Park Lane corner no longer comes on at dusk — it flickers for a second and goes dark, leaving the whole bend unlit at night. Started after the recent voltage fluctuations.',
    story: [filed(), assigned(6, 'Sara Iqbal'), started({ ago: 1.5 }, 'Sara Iqbal', 31)], workStartedAgoH: 1.5, startM: 31 },
  { id: 'MCM-92846', category: 'STREET LIGHT', status: 'REPORTED', citizen: 'Hina Rafiq', daysAgo: 1, upvotes: 17,
    before: 'sl-leaning-pole',
    description: 'A street light pole on the DHQ Hospital road was bent over by Tuesday\'s windstorm. The lamp head is lying on the verge and the pole is leaning towards the road — dangerous for ambulances and rickshaws.',
    story: [filed()] },
  { id: 'MCM-92847', category: 'STREET LIGHT', status: 'ASSIGNED', citizen: 'Arsalan Khan', worker: 'Tariq Ahmed', daysAgo: 2, upvotes: 23,
    before: 'sl-knocked-down-pole',
    description: 'A vehicle hit the street light pole on the Allama Iqbal Road verge outside the bank — the pole is snapped off and the lamp is lying in the grass. This stretch is now very dark for people walking from the bus stop at night.',
    story: [filed(), assigned(4, 'Tariq Ahmed')] },
  { id: 'MCM-92848', category: 'STREET LIGHT', status: 'RESOLVED', citizen: 'Sadia Parveen', worker: 'Sara Iqbal', daysAgo: 12, upvotes: 9,
    before: 'sl-taped-pole', after: 'sl-after-lit-road', rating: 4, feedback: 'Pole was replaced within two days and the street is bright again. Thank you!',
    description: 'A loader truck hit the street light pole on E/2 Street. The pole is dented and someone has wrapped it in tape; the light is off since then.',
    story: [filed(), assigned(3, 'Sara Iqbal'), started(26, 'Sara Iqbal', 12), proof(31, 'Sara Iqbal', 15), confirmed(40, 4, 'Pole was replaced within two days and the street is bright again. Thank you!')], proofM: 15 },

  // ---------------- SEWERAGE ----------------
  { id: 'MCM-92832', category: 'SEWERAGE', status: 'IN PROGRESS', citizen: 'Fatima Ahmed', worker: 'Ahmed Raza', daysAgo: 2, upvotes: 42,
    before: 'sw-manhole-overflow',
    description: 'Sewer water is overflowing from the manhole on Street 12 and spreading down the lanes. The smell is unbearable and people have to wade through it to reach the mosque.',
    story: [filed(), assigned(3, 'Ahmed Raza'), started({ ago: 2 }, 'Ahmed Raza', 26)], workStartedAgoH: 2, startM: 26 },
  { id: 'MCM-9921', category: 'SEWERAGE', status: 'REPORTED', citizen: 'Arsalan Khan', daysAgo: 1, upvotes: 84,
    before: 'sw-burst-main',
    description: 'The main water supply line has burst on Akbar Road — water is gushing several feet high and the road is flooding. Houses in the surrounding blocks report very low pressure.',
    story: [filed('Complaint registered by citizen with photo and GPS pin. Critical flooding alert raised for the water supply division.')] },
  { id: 'MCM-92840', category: 'SEWERAGE', status: 'REPORTED', citizen: 'Adnan Jamil', daysAgo: 2, upvotes: 31,
    before: 'sw-broken-manhole',
    description: 'The concrete manhole cover at Chowk Shaheedan has collapsed, leaving an open hole full of rubbish in the middle of the road. Very dangerous for motorcyclists at night.',
    story: [filed()] },
  { id: 'MCM-92844', category: 'SEWERAGE', status: 'AWAITING VERIFICATION', citizen: 'Bilal Butt', worker: 'Ahmed Raza', daysAgo: 5, upvotes: 18,
    before: 'sw-pipe-burst-flood', after: 'sw-after-new-pipe',
    description: 'A distribution pipe has split near the family park and water is flowing across the road and into the play area, turning it into mud.',
    story: [filed(), assigned(4, 'Ahmed Raza'), started({ ago: 26 }, 'Ahmed Raza', 19), proof({ ago: 21 }, 'Ahmed Raza', 24)], proofM: 24 },
  { id: 'MCM-92849', category: 'SEWERAGE', status: 'ASSIGNED', citizen: 'Noman Akhtar', worker: 'Ahmed Raza', daysAgo: 1, upvotes: 36,
    before: 'sw-waterlogged-road',
    description: 'The storm drain on Sabzi Mandi main road is blocked. Even light rain leaves the road waterlogged for hours and buses are splashing dirty water onto the shops.',
    story: [filed(), assigned(5, 'Ahmed Raza')] },
  { id: 'MCM-92850', category: 'SEWERAGE', status: 'REPORTED', citizen: 'Hina Rafiq', daysAgo: 3, upvotes: 26,
    before: 'sw-choked-nala',
    description: 'The nala behind Sector G-1 is completely choked with plastic bags and household waste. Water is stagnant, mosquitoes are breeding and it will overflow into houses when it rains.',
    story: [filed()] },
  { id: 'MCM-92851', category: 'SEWERAGE', status: 'RESOLVED', citizen: 'Arsalan Khan', worker: 'Ahmed Raza', daysAgo: 14, upvotes: 14,
    before: 'sw-open-drain-lane', after: 'sw-after-reinstated', rating: 5, feedback: 'Leak fixed and the lane was resurfaced. Very professional team.',
    description: 'The open sewer drain along Street 4 is broken and leaking into the lane. Sewage collects in front of the houses and the slabs over the drain are cracked.',
    story: [filed(), assigned(2, 'Ahmed Raza'), started(20, 'Ahmed Raza', 11), proof(27, 'Ahmed Raza', 13), confirmed(33, 5, 'Leak fixed and the lane was resurfaced. Very professional team.')], proofM: 13 },

  // ---------------- GARBAGE ----------------
  { id: 'MIR-8842', category: 'GARBAGE', status: 'DELAYED', citizen: 'Zainab Hassan', worker: 'Raja Naveed', daysAgo: 4, upvotes: 24,
    before: 'gb-heap',
    description: 'A huge heap of solid waste has been left uncollected for three days at the Block C intersection. The container is full and garbage is spilling across the road.',
    story: [filed(), assigned(3, 'Raja Naveed'), started({ ago: 30 }, 'Raja Naveed', 21)],
    escalation: { type: 'impediment', category: 'other', resource: 'Other', expectedDelayHours: 24, urgency: 'high', reason: 'Compactor truck MCM-SAN-07 broke down (gearbox failure) on the way to site; the load is too large to clear by hand cart.', agoH: 28 } },
  { id: 'MCM-92841', category: 'GARBAGE', status: 'ASSIGNED', citizen: 'Zainab Hassan', worker: 'Raja Naveed', daysAgo: 2, upvotes: 22,
    before: 'gb-overflow-container',
    description: 'The community waste container near the commercial market is overflowing and rubbish has spread onto the footpath and road. Cattle and stray dogs are scattering it further.',
    story: [filed(), assigned(4, 'Raja Naveed')] },
  { id: 'MCM-92845', category: 'GARBAGE', status: 'REPORTED', citizen: 'Bilal Butt', daysAgo: 3, upvotes: 9,
    before: 'gb-construction-debris',
    description: 'Construction debris — broken bricks and plaster — has been dumped on the street behind the shopping arcade. It is blocking half the lane.',
    story: [filed()] },
  { id: 'MCM-92852', category: 'GARBAGE', status: 'REPORTED', citizen: 'Noman Akhtar', daysAgo: 0.3, upvotes: 41,
    before: 'gb-burning',
    description: 'Someone is burning a large garbage pile beside the Mirpur Bypass every evening. Thick smoke drifts over the road and nearby houses — children are coughing.',
    story: [filed()] },
  { id: 'MCM-92853', category: 'GARBAGE', status: 'AWAITING VERIFICATION', citizen: 'Hina Rafiq', worker: 'Sana Malik', daysAgo: 3, upvotes: 19,
    before: 'gb-uncollected-alley', after: 'gb-after-swept',
    description: 'The market lane off Haul Road has not been swept for a week. Waste from the shops is piled along the wall and animals are feeding on it.',
    story: [filed(), assigned(2, 'Sana Malik'), started({ ago: 6 }, 'Sana Malik', 17), proof({ ago: 4 }, 'Sana Malik', 20)], proofM: 20 },
  { id: 'MCM-92854', category: 'GARBAGE', status: 'DELAYED', citizen: 'Sadia Parveen', worker: 'Sana Malik', daysAgo: 2, upvotes: 15,
    before: 'gb-overflow-bin',
    description: 'All the bins at the general bus stand are overflowing and cups and wrappers are scattered around the waiting area.',
    story: [filed(), assigned(3, 'Sana Malik'), started({ ago: 9 }, 'Sana Malik', 28)],
    escalation: { type: 'impediment', category: 'road_blocked', resource: 'Road blocked / heavy traffic', expectedDelayHours: 4, urgency: 'medium', reason: 'Bus stand entrance is blocked by a political rally; the collection vehicle cannot reach the bins until the procession clears.', agoH: 8 } },

  // ---------------- ROAD REPAIR ----------------
  { id: 'MIR-8835', category: 'ROAD REPAIR', status: 'RESOLVED', citizen: 'Maria Siddiqui', worker: 'Saima Batool', daysAgo: 18, upvotes: 15,
    before: 'rd-pothole-closeup', after: 'rd-after-patching', rating: 5, feedback: 'Great quality and response!',
    description: 'A deep pothole on Mirpur Highway near the stadium is filling with water and damaging car tyres. Motorbikes swerve into traffic to avoid it.',
    story: [filed(), assigned(5, 'Saima Batool'), started(28, 'Saima Batool', 16), proof(33, 'Saima Batool', 18), confirmed(45, 5, 'Great quality and response!')], proofM: 18 },
  { id: 'MCM-92843', category: 'ROAD REPAIR', status: 'HELP PENDING', citizen: 'Ayesha Malik', worker: 'Zubair Khan', daysAgo: 5, upvotes: 55,
    before: 'rd-potholed-road',
    description: 'The Mirpur Bypass near Chitterpari is full of large potholes after the rains. Vehicles brake suddenly and there have already been two minor accidents.',
    story: [filed(), assigned(6, 'Zubair Khan'), started({ ago: 20 }, 'Zubair Khan', 23)],
    escalation: { type: 'assistance', category: 'machinery', resource: 'Vibratory road roller', quantity: 1, urgency: 'high', reason: 'Area is about 40 m² across several potholes; hand tamping will not compact the asphalt properly on a trunk road carrying heavy vehicles.', agoH: 19 } },
  { id: 'MCM-92855', category: 'ROAD REPAIR', status: 'REPORTED', citizen: 'Adnan Jamil', daysAgo: 1, upvotes: 33,
    before: 'rd-road-edge-collapse',
    description: 'The road edge on the bypass near Chitterpari bridge has eroded and collapsed. Someone has put a few barriers but at night the drop is hard to see.',
    story: [filed()] },
  { id: 'MCM-92856', category: 'ROAD REPAIR', status: 'ASSIGNED', citizen: 'Sadia Parveen', worker: 'Zubair Khan', daysAgo: 2, upvotes: 11,
    before: 'rd-cracked-road',
    description: 'The main street in Sector F-2 is badly cracked along its whole length. Water seeps into the cracks and it is starting to break into potholes.',
    story: [filed(), assigned(7, 'Zubair Khan')] },
  { id: 'MCM-92857', category: 'ROAD REPAIR', status: 'RESOLVED', citizen: 'Noman Akhtar', worker: 'Saima Batool', daysAgo: 5, upvotes: 20,
    before: 'rd-waterlogged-pothole', after: 'rd-after-patched-road', rating: 4, feedback: 'Potholes patched well. Please also fix the drainage so they do not come back.',
    description: 'Several potholes on the Jatlan Road link in Sector F-1 are permanently waterlogged. One shoe was lost in a pothole by a schoolchild this morning.',
    story: [filed(), assigned(3, 'Saima Batool'), started(22, 'Saima Batool', 20), proof(29, 'Saima Batool', 23), confirmed(36, 4, 'Potholes patched well. Please also fix the drainage so they do not come back.')], proofM: 23 },
  // ---------------- Added so every worker has a new task + a task in progress ----------------
  // Sewerage & Water — Maria J.
  { id: 'MCM-92858', category: 'SEWERAGE', status: 'IN PROGRESS', citizen: 'Ayesha Malik', worker: 'Maria J.', daysAgo: 2, upvotes: 21, severity: 'urgent',
    before: 'sw-open-drain-lane',
    description: 'The covered drain along Mian Muhammad Road has broken open and grey water is running down the lane past the primary school gate. Children walk through it every morning.',
    story: [filed(), assigned(4, 'Maria J.'), started({ ago: 3 }, 'Maria J.', 24)], workStartedAgoH: 3, startM: 24 },
  { id: 'MCM-92859', category: 'SEWERAGE', status: 'ASSIGNED', citizen: 'Noman Akhtar', worker: 'Maria J.', daysAgo: 1, upvotes: 12, severity: 'moderate',
    before: 'sw-broken-manhole',
    description: 'The manhole cover on the Allama Iqbal Road service lane is cracked in half and rocks when cars drive over it. It will give way soon.',
    story: [filed(), assigned(3, 'Maria J.')] },
  // Electrical — Tariq Ahmed, Sara Iqbal, Bilal Hussain
  { id: 'MCM-92860', category: 'STREET LIGHT', status: 'IN PROGRESS', citizen: 'Fatima Ahmed', worker: 'Tariq Ahmed', daysAgo: 2, upvotes: 16, severity: 'moderate',
    before: 'sl-lamp-off-dusk',
    description: 'Four street lights in a row on Kotli Road near Sector C-3 stay off after sunset. The stretch is completely dark and two shops were burgled last week.',
    story: [filed(), assigned(5, 'Tariq Ahmed'), started({ ago: 1 }, 'Tariq Ahmed', 19)], workStartedAgoH: 1, startM: 19 },
  { id: 'MCM-92861', category: 'STREET LIGHT', status: 'ASSIGNED', citizen: 'Sadia Parveen', worker: 'Sara Iqbal', daysAgo: 1, upvotes: 10, severity: 'minor',
    before: 'sl-taped-pole',
    description: 'The light pole outside the Nangi Road dispensary has been taped up after a minor collision and the lamp now blinks on and off all night.',
    story: [filed(), assigned(4, 'Sara Iqbal')] },
  { id: 'MCM-92862', category: 'STREET LIGHT', status: 'IN PROGRESS', citizen: 'Bilal Butt', worker: 'Bilal Hussain', daysAgo: 2, upvotes: 27, severity: 'urgent',
    before: 'sl-leaning-pole',
    description: 'A street light pole on Cantt Road is leaning dangerously over the footpath after its base corroded. It could fall onto pedestrians or the road at any time.',
    story: [filed(), assigned(2, 'Bilal Hussain'), started({ ago: 2 }, 'Bilal Hussain', 15)], workStartedAgoH: 2, startM: 15 },
  { id: 'MCM-92863', category: 'STREET LIGHT', status: 'ASSIGNED', citizen: 'Ayesha Malik', worker: 'Bilal Hussain', daysAgo: 1, upvotes: 8, severity: 'moderate',
    before: 'sl-smashed-lantern',
    description: 'The lantern of the decorative street light at the New City roundabout has been smashed and the bulb is hanging out of the frame.',
    story: [filed(), assigned(6, 'Bilal Hussain')] },
  // Sanitation — Raja Naveed, Sana Malik, Ahmed Hassan
  { id: 'MCM-92864', category: 'GARBAGE', status: 'IN PROGRESS', citizen: 'Maria Siddiqui', worker: 'Raja Naveed', daysAgo: 1, upvotes: 14, severity: 'moderate',
    before: 'gb-overflow-bin',
    description: 'The large bin behind the Sector D-2 main market has not been emptied for four days. Rubbish is piled around it and the smell reaches the houses opposite.',
    story: [filed(), assigned(3, 'Raja Naveed'), started({ ago: 1.5 }, 'Raja Naveed', 22)], workStartedAgoH: 1.5, startM: 22 },
  { id: 'MCM-92865', category: 'GARBAGE', status: 'IN PROGRESS', citizen: 'Zainab Hassan', worker: 'Sana Malik', daysAgo: 1, upvotes: 19, severity: 'urgent',
    before: 'gb-heap',
    description: 'A heap of household waste has built up beside the Hospital Road nala in Sector C-2. Stray dogs are tearing the bags open and the waste is sliding into the drain.',
    story: [filed(), assigned(2, 'Sana Malik'), started({ ago: 2.5 }, 'Sana Malik', 18)], workStartedAgoH: 2.5, startM: 18 },
  { id: 'MCM-92866', category: 'GARBAGE', status: 'ASSIGNED', citizen: 'Adnan Jamil', worker: 'Sana Malik', daysAgo: 1, upvotes: 7, severity: 'minor',
    before: 'gb-uncollected-alley',
    description: 'The back alley off Dhangri Road in Sector E-1 has not been swept for over a week and shop waste is collecting along the walls.',
    story: [filed(), assigned(5, 'Sana Malik')] },
  { id: 'MCM-92867', category: 'GARBAGE', status: 'IN PROGRESS', citizen: 'Bilal Butt', worker: 'Ahmed Hassan', daysAgo: 2, upvotes: 23, severity: 'urgent',
    before: 'gb-overflow-container',
    description: 'The waste container at Kashmir Market is overflowing onto the road and blocking one lane. Delivery vans are driving over the rubbish and spreading it.',
    story: [filed(), assigned(3, 'Ahmed Hassan'), started({ ago: 1 }, 'Ahmed Hassan', 20)], workStartedAgoH: 1, startM: 20 },
  { id: 'MCM-92868', category: 'GARBAGE', status: 'ASSIGNED', citizen: 'Fatima Ahmed', worker: 'Ahmed Hassan', daysAgo: 1, upvotes: 9, severity: 'moderate',
    before: 'gb-construction-debris',
    description: 'Builders have dumped broken bricks and cement bags at the Ghazi Chowk corner in Sector B-1, narrowing the turn for buses.',
    story: [filed(), assigned(4, 'Ahmed Hassan')] },
  // Road Works — Saima Batool, Zubair Khan
  { id: 'MCM-92869', category: 'ROAD REPAIR', status: 'IN PROGRESS', citizen: 'Ayesha Malik', worker: 'Saima Batool', daysAgo: 3, upvotes: 29, severity: 'urgent',
    before: 'rd-potholed-road',
    description: 'Islamgarh Road at the Sector C-5 turn is covered in deep potholes after the rain. Rickshaws are tipping and traffic backs up every evening.',
    story: [filed(), assigned(5, 'Saima Batool'), started({ ago: 4 }, 'Saima Batool', 27)], workStartedAgoH: 4, startM: 27 },
  { id: 'MCM-92870', category: 'ROAD REPAIR', status: 'ASSIGNED', citizen: 'Zainab Hassan', worker: 'Saima Batool', daysAgo: 1, upvotes: 11, severity: 'moderate',
    before: 'rd-cracked-road',
    description: 'The road surface on the Pul Manda link in Sector B-3 has cracked into large plates and is starting to break apart near the bridge approach.',
    story: [filed(), assigned(6, 'Saima Batool')] },
  { id: 'MCM-92871', category: 'ROAD REPAIR', status: 'IN PROGRESS', citizen: 'Hina Rafiq', worker: 'Zubair Khan', daysAgo: 2, upvotes: 18, severity: 'urgent',
    before: 'rd-road-edge-collapse',
    description: 'The edge of Jarikas Road in Sector X-1 has washed out next to the culvert. One wheel of a loaded truck nearly slipped off yesterday.',
    story: [filed(), assigned(3, 'Zubair Khan'), started({ ago: 2 }, 'Zubair Khan', 25)], workStartedAgoH: 2, startM: 25 },
  // Resolved a few hours ago — its pin is still on the live map (resolved pins leave after 24 h)
  { id: 'MCM-92872', category: 'GARBAGE', status: 'RESOLVED', citizen: 'Adnan Jamil', worker: 'Ahmed Hassan', daysAgo: 1, upvotes: 13, severity: 'moderate',
    before: 'gb-burning', after: 'gb-after-swept', rating: 5, feedback: 'The pile was cleared and the area was swept the same day. Thank you!',
    description: 'Waste was being dumped and set on fire every night on the empty plot along Kalyal Road in Sector D-3, filling the street with smoke.',
    story: [filed(), assigned(2, 'Ahmed Hassan'), started(5, 'Ahmed Hassan', 14), proof({ ago: 9 }, 'Ahmed Hassan', 16), confirmed({ ago: 5 }, 5, 'The pile was cleared and the area was swept the same day. Thank you!')], proofM: 16 },
];


const wipe = async () => {
  await Promise.all([User.deleteMany({}), Ticket.deleteMany({}), Notification.deleteMany({}), SupportRequest.deleteMany({})]);
  console.log('[Seed] Cleared users, tickets, notifications and support requests');
};

// Event time: hours-after-filing (number) or { ago: hours before now }
const eventTime = (filedAt, h) => (typeof h === 'object' ? NOW - h.ago * HOUR : filedAt + h * HOUR);

const buildTicket = (t, citizens, workers) => {
  const where = TICKET_LOCATIONS[t.id];
  const filedAt = NOW - t.daysAgo * 24 * HOUR;
  const worker = t.worker ? workers[t.worker] : null;
  const citizen = citizens[t.citizen];
  const lat = Number(where.coordinates.lat);
  const lng = Number(where.coordinates.lng);

  const updates = t.story.map(([h, type, title, desc]) => ({ time: new Date(Math.min(eventTime(filedAt, h), NOW - 60 * 1000)), type, title, desc }));

  const escalations = [];
  if (t.escalation) {
    const e = t.escalation;
    const at = new Date(NOW - e.agoH * HOUR);
    escalations.push({ ...e, raisedBy: worker?._id, raisedByName: worker?.name || '', status: 'open', createdAt: at });
    updates.push(
      e.type === 'assistance'
        ? { time: at, type: 'worker', title: `Help requested: ${{ crew: 'Additional crew', machinery: 'Machinery / vehicle', specialist: 'Specialist technician', safety: 'Traffic police / site security', medical: 'Medical emergency' }[e.category]}`, desc: `${worker.name} requested ${e.quantity} × ${e.resource} (${e.urgency} urgency). Reason: ${e.reason}` }
        : { time: at, type: 'worker', title: `Impediment: ${e.resource}`, desc: `${worker.name} paused work — expected delay ~${e.expectedDelayHours}h. Details: ${e.reason}` }
    );
  }
  updates.sort((a, b) => b.time - a.time); // newest first

  // Gear confirmed for every job that has been started
  const startedJob = t.story.some(([, , title]) => title === 'Work Session Started');
  const gearChecklist = startedJob
    ? templateFor(t.category).map((g, i) => ({ key: g.key, checked: g.essential || i % 2 === 0 }))
    : [];

  const startEvent = updates.find((u) => u.title === 'Work Session Started');
  const proofEvent = updates.find((u) => u.title === 'After-Work Photo Uploaded');
  const fix = (m, at) => ({ ...offset(lat, lng, m / Math.SQRT2), accuracy: 8 + (m % 7), distanceM: m, at });

  return {
    ticketId: t.id,
    title: where.title,
    description: t.description,
    category: t.category,
    location: where.location,
    coordinates: where.coordinates,
    municipalZone: where.municipalZone,
    reportedDate: formatReportedDate(filedAt),
    status: t.status,
    citizen: citizen._id,
    citizenName: citizen.name,
    citizenInitials: initialsOf(citizen.name),
    assignedWorker: worker ? worker._id : null,
    assignedWorkerName: worker ? worker.name : 'Unassigned',
    workerInitials: worker ? initialsOf(worker.name) : '',
    beforePhoto: photo(t.before),
    afterPhoto: t.after && ['AWAITING VERIFICATION', 'RESOLVED'].includes(t.status) ? photo(t.after) : null,
    // Citizen severity votes: the reporter's own vote plus earlier residents' votes (anonymous tally)
    ...seedVotes(t, citizen),
    rating: t.rating || 0,
    feedbackText: t.feedback || '',
    workStartedAt: t.status === 'IN PROGRESS' && startEvent ? startEvent.time : null,
    // Closing time (resolved pins leave the live map 24 h after this)
    resolvedAt: t.status === 'RESOLVED' ? updates.find((u) => u.title === 'Citizen Confirmed Resolution')?.time || null : null,
    startCheckIn: startEvent ? fix(t.startM || 20, startEvent.time) : null,
    completionProof: proofEvent
      ? {
          gps: fix(t.proofM || 20, proofEvent.time),
          gpsStatus: 'verified',
          photoTakenAt: new Date(proofEvent.time.getTime() - 4 * 60 * 1000),
          submittedAt: proofEvent.time,
          timeStatus: 'synchronized',
        }
      : null,
    gearChecklist,
    escalations,
    updates,
    createdAt: new Date(filedAt),
  };
};

// Spreads a ticket's demo vote count over severity levels around a typical level for its size
// (most residents agree, some rate it one step higher or lower), so priorities look realistic.
const SEV = ['minor', 'moderate', 'urgent', 'critical'];
const seedVotes = (t, citizen) => {
  const total = Math.max(1, t.upvotes || 1);
  const base = SEV.indexOf(t.severity || legacyLevel(total));
  const tally = { minor: 0, moderate: 0, urgent: 0, critical: 0 };
  const up = Math.min(3, base + 1);
  const down = Math.max(0, base - 1);
  const nUp = up === base ? 0 : Math.floor(total * 0.15);
  const nDown = down === base ? 0 : Math.floor(total * 0.25);
  tally[SEV[up]] += nUp;
  tally[SEV[down]] += nDown;
  tally[SEV[base]] += total - nUp - nDown; // includes the reporter's own vote
  return {
    upvotes: total,
    upvotedBy: [citizen._id],
    severityVotes: [{ user: citizen._id, level: SEV[base], at: new Date(NOW - t.daysAgo * 24 * HOUR) }],
    severityTally: tally,
  };
};

const seed = async () => {
  await wipe();

  // Users are created one by one so the password-hashing hook runs
  const admin = await User.create({ ...ADMIN, password: PASSWORDS.admin, role: 'admin' });

  // On-duty workers clocked in at 08:00 today (or 2h ago when earlier); "Away" workers are off shift
  const shiftStart = new Date();
  shiftStart.setHours(8, 0, 0, 0);
  if (shiftStart > new Date()) shiftStart.setTime(NOW - 2 * HOUR);

  const workers = {};
  for (const w of WORKERS) {
    const { name, email, phone, cnic, title, employeeId, department, specialty, roleLabel, status, shift, detail, near } = w;
    const away = status === 'Away';
    workers[name] = await User.create({
      name, email, phone, cnic,
      title: title || 'Field Technician',
      area: 'Mirpur',
      password: PASSWORDS.worker,
      role: 'worker',
      workerDetails: {
        employeeId, department, specialty, roleLabel, status, shift,
        detail: detail || (away ? 'OFF SHIFT' : 'ON SHIFT'),
        shiftStartedAt: away ? null : shiftStart,
        lastLocation: near ? { lat: near[0], lng: near[1], accuracy: 12, at: new Date(NOW - 20 * 60 * 1000) } : { lat: DEPOT.lat, lng: DEPOT.lng, accuracy: 25, at: new Date(NOW - 3 * HOUR) },
        approvalStatus: 'approved',
      },
    });
  }

  for (const a of APPLICANTS) {
    const created = await User.create({
      name: a.name, email: a.email, cnic: a.cnic, phone: a.phone, area: a.area,
      password: PASSWORDS.worker,
      role: 'worker',
      title: 'Field Technician',
      workerDetails: { specialty: a.specialty, department: a.department, roleLabel: a.roleLabel, approvalStatus: 'pending' },
    });
    await User.collection.updateOne({ _id: created._id }, { $set: { createdAt: new Date(NOW - a.hoursAgo * HOUR) } });
  }

  const citizens = {};
  for (const c of CITIZENS) citizens[c.name] = await User.create({ ...c, password: PASSWORDS.citizen, role: 'citizen' });
  for (const name of new Set(TICKETS.map((t) => t.citizen))) {
    if (!citizens[name]) throw new Error(`Ticket author "${name}" is not one of the seeded citizens`);
  }

  // Tickets (createdAt overridden to the filing time)
  for (const t of TICKETS) {
    const { createdAt, ...doc } = buildTicket(t, citizens, workers);
    const created = await Ticket.create(doc);
    await Ticket.collection.updateOne({ _id: created._id }, { $set: { createdAt } });
  }

  // Pending job requests: workers asked to take these from the live map, awaiting admin approval
  const claimDemo = [
    { ticketId: 'MCM-92846', worker: 'Bilal Hussain', note: 'I am on the next street with the bucket truck — can fix it in 30 minutes.', agoH: 1.5 },
    { ticketId: 'MCM-92850', worker: 'Maria J.', note: '', agoH: 0.5 },
  ];
  for (const c of claimDemo) {
    const w = workers[c.worker];
    if (!w) continue;
    const at = new Date(NOW - c.agoH * HOUR);
    await Ticket.updateOne(
      { ticketId: c.ticketId, assignedWorker: null },
      {
        $push: {
          claimRequests: { worker: w._id, workerName: w.name, note: c.note, at },
          updates: { $each: [{ time: at, type: 'worker', title: 'Job requested', desc: `${w.name} asked to take this job from the field map. Awaiting admin approval.` }], $position: 0 },
        },
      }
    );
  }

  // Support inbox: citizens, guests and field workers (equipment + fleet requests)
  const ago = (h) => new Date(NOW - h * HOUR);
  const support = [
    // Citizens
    { requestId: 'SUP-40101', user: citizens['Arsalan Khan']._id, role: 'citizen', name: 'Arsalan Khan', email: 'arsalan.khan@example.com', phone: '+92 345 9988776', category: 'complaint', subject: 'Water main burst on Akbar Road still not attended', message: 'I reported MCM-9921 yesterday. Water is still gushing and the road is flooded. Can you tell me when a crew will reach the site?', ticketId: 'MCM-9921', createdAt: ago(5) },
    { requestId: 'SUP-40102', user: citizens['Hina Rafiq']._id, role: 'citizen', name: 'Hina Rafiq', email: 'hina.rafiq@example.com', phone: '+92 300 5544332', category: 'account', subject: 'Cannot change my phone number', message: 'When I update my phone number in Account Settings I get a format error. My number is a Zong number 0315-xxxxxxx.', status: 'resolved', reply: 'Please enter the number in the format +92 315 1234567 (with country code). We have also made the error message clearer.', resolvedAt: ago(20), createdAt: ago(30) },
    { requestId: 'SUP-40103', user: citizens['Noman Akhtar']._id, role: 'citizen', name: 'Noman Akhtar', email: 'noman.akhtar@example.com', phone: '+92 341 2299887', category: 'feedback', subject: 'Thank you for the quick pothole repair', message: 'The potholes on the Jatlan Road link were patched quickly. Please also look at the drainage there so the water does not collect again.', ticketId: 'MCM-92857', createdAt: ago(60) },
    { requestId: 'SUP-40104', user: citizens['Sadia Parveen']._id, role: 'citizen', name: 'Sadia Parveen', email: 'sadia.parveen@example.com', phone: '+92 332 7788123', category: 'general', subject: 'Garbage collection timings for Sector F-1', message: 'What are the daily garbage collection timings in Sector F-1? Our street is skipped on some days.', createdAt: ago(14) },
    // Guest
    { requestId: 'SUP-40105', role: 'guest', name: 'Kashif Mehmood', email: 'kashif.mehmood@example.com', phone: '+92 300 1239988', category: 'city_hall', subject: 'Meeting with the Sanitation Officer', message: 'I represent the Sector C-2 traders association and would like an appointment with the sanitation officer about market cleaning.', createdAt: ago(26) },
    // Field workers — equipment
    { requestId: 'SUP-40201', user: workers['Ahmed Raza']._id, role: 'worker', name: 'Ahmed Raza', email: 'ahmed.raza@mcmirpur.gov.pk', phone: '+92 301 5558822', category: 'equipment', subject: 'Gas detector showing sensor fault', message: 'My H2S/methane gas detector shows "SENSOR ERR" after the bump test. I cannot enter manholes safely without it. Requesting a replacement unit.', ticketId: 'MCM-92832', details: { item: 'Gas detector (H₂S / methane)', issueType: 'broken', urgency: 'high' }, createdAt: ago(3) },
    { requestId: 'SUP-40202', user: workers['Raja Naveed']._id, role: 'worker', name: 'Raja Naveed', email: 'raja.naveed@mcmirpur.gov.pk', phone: '+92 345 7788990', category: 'equipment', subject: 'Need new heavy-duty gloves and masks for crew', message: 'Our crew of 4 has worn-out gloves and only two dust masks left. Requesting 4 pairs of heavy-duty gloves and a box of masks.', details: { item: 'Heavy-duty gloves & dust masks (crew of 4)', issueType: 'new_required', urgency: 'medium' }, createdAt: ago(22) },
    { requestId: 'SUP-40203', user: workers['Tariq Ahmed']._id, role: 'worker', name: 'Tariq Ahmed', email: 'tariq.ahmed@mcmirpur.gov.pk', phone: '+92 300 9988771', category: 'equipment', subject: 'Insulated gloves torn', message: 'One of my 1 kV insulated gloves has a tear near the thumb. It failed the air test and must be replaced.', details: { item: 'Insulated electrical gloves (1 kV)', issueType: 'broken', urgency: 'high' }, status: 'resolved', reply: 'Replacement pair issued from the Electrical store — collect from the depot counter.', resolvedAt: ago(40), createdAt: ago(52) },
    // Field workers — fleet operations
    { requestId: 'SUP-40301', user: workers['Raja Naveed']._id, role: 'worker', name: 'Raja Naveed', email: 'raja.naveed@mcmirpur.gov.pk', phone: '+92 345 7788990', category: 'fleet', subject: 'Compactor truck MCM-SAN-07 broke down', message: 'Gearbox failure on the way to MIR-8842. Truck is parked at Sector D-4 roundabout. Need a tow and a replacement compactor for today\'s route.', ticketId: 'MIR-8842', details: { vehicle: 'Garbage compactor truck', need: 'breakdown', urgency: 'critical', location: 'Sector D-4 roundabout' }, createdAt: ago(28) },
    { requestId: 'SUP-40302', user: workers['Zubair Khan']._id, role: 'worker', name: 'Zubair Khan', email: 'zubair.khan@mcmirpur.gov.pk', phone: '+92 321 6677889', category: 'fleet', subject: 'Road roller needed at Mirpur Bypass', message: 'Need the vibratory road roller at Chitterpari for the bypass pothole job (MCM-92843). Asphalt is already on site.', ticketId: 'MCM-92843', details: { vehicle: 'Road roller', need: 'dispatch', urgency: 'high', location: 'Mirpur Bypass, Chitterpari' }, createdAt: ago(19) },
    { requestId: 'SUP-40303', user: workers['Saima Batool']._id, role: 'worker', name: 'Saima Batool', email: 'saima.batool@mcmirpur.gov.pk', phone: '+92 333 1122334', category: 'fleet', subject: 'Crew transport to Sector F-1 south', message: 'Need the crew van for 3 workers and tools to the Jatlan Road link job tomorrow morning at 8.', ticketId: 'MCM-92857', details: { vehicle: 'Crew van', need: 'transport', urgency: 'low', location: 'Depot → Sector F-1 South' }, status: 'resolved', reply: 'Crew van MCM-VAN-02 booked for 07:45 from the depot.', resolvedAt: ago(200), createdAt: ago(210) },
  ];
  for (const s of support) {
    const { createdAt, ...doc } = s;
    const created = await SupportRequest.create({ status: 'open', ...doc });
    await SupportRequest.collection.updateOne({ _id: created._id }, { $set: { createdAt } });
  }

  // Notifications mirroring the seeded state
  const arsalan = citizens['Arsalan Khan'];
  const ahmed = workers['Ahmed Raza'];
  const L = (id) => TICKET_LOCATIONS[id].title;
  const notes = [
    // Citizens
    { targetRole: 'citizen', recipient: arsalan._id, ticketId: 'MCM-92831', title: 'Review required — after-work photo uploaded', message: 'Sara Iqbal finished work on MCM-92831. Review the after photo and confirm the repair.', type: 'verification_required', afterPhoto: photo('sl-after-lit-street'), at: 27 },
    { targetRole: 'citizen', recipient: arsalan._id, ticketId: 'MCM-92847', title: 'Technician assigned', message: 'Tariq Ahmed has been assigned to your report MCM-92847.', type: 'assigned', at: 44 },
    { targetRole: 'citizen', recipient: arsalan._id, ticketId: 'MCM-92851', title: 'Ticket resolved', message: 'You confirmed MCM-92851 as fixed. Thank you for the 5-star rating!', type: 'resolved', read: true, at: 300 },
    { targetRole: 'citizen', recipient: citizens['Bilal Butt']._id, ticketId: 'MCM-92844', title: 'Review required — after-work photo uploaded', message: 'Ahmed Raza finished work on MCM-92844. Review the after photo and confirm the repair.', type: 'verification_required', afterPhoto: photo('sw-after-new-pipe'), at: 21 },
    { targetRole: 'citizen', recipient: citizens['Hina Rafiq']._id, ticketId: 'MCM-92853', title: 'Review required — after-work photo uploaded', message: 'Sana Malik finished work on MCM-92853. Review the after photo and confirm the repair.', type: 'verification_required', afterPhoto: photo('gb-after-swept'), at: 4 },
    { targetRole: 'citizen', recipient: citizens['Zainab Hassan']._id, ticketId: 'MIR-8842', title: 'Repair delayed', message: 'Work on MIR-8842 is paused (compactor truck breakdown), expected ~24h. The municipal team has been informed.', type: 'update', at: 28 },
    // Workers
    { targetRole: 'worker', recipient: ahmed._id, ticketId: 'MCM-92849', title: 'New task assigned', message: `You were dispatched to MCM-92849: ${L('MCM-92849')}.`, type: 'task_assigned', at: 19 },
    { targetRole: 'worker', recipient: ahmed._id, ticketId: 'MCM-92844', title: 'Submitted for citizen approval', message: 'After-work photo sent for MCM-92844. Waiting for Bilal Butt to verify.', type: 'awaiting_citizen', afterPhoto: photo('sw-after-new-pipe'), at: 21 },
    { targetRole: 'worker', recipient: ahmed._id, ticketId: 'MCM-92851', title: 'Citizen confirmed resolution', message: 'Arsalan Khan closed MCM-92851 with 5/5 stars.', type: 'resolved', read: true, at: 300 },
    { targetRole: 'worker', recipient: ahmed._id, ticketId: 'SUP-40201', title: 'Equipment request received', message: 'Your gas detector replacement request (SUP-40201) is with the stores officer.', type: 'support_reply', at: 2 },
    { targetRole: 'worker', recipient: workers['Zubair Khan']._id, ticketId: 'MCM-92843', title: 'Reminder from administration', message: 'Please prioritise MCM-92843 — the road roller is being arranged.', type: 'reminder', at: 10 },
    // Admin
    { targetRole: 'admin', ticketId: 'MCM-9921', title: 'New citizen report filed', message: `SEWERAGE — ${L('MCM-9921')} (MCM-9921) needs review in Assignments.`, type: 'new_report', at: 24 },
    { targetRole: 'admin', ticketId: 'MCM-92852', title: 'New citizen report filed', message: `GARBAGE — ${L('MCM-92852')} (MCM-92852) needs review in Assignments.`, type: 'new_report', at: 7 },
    { targetRole: 'admin', ticketId: 'MCM-92843', title: 'Help requested — Machinery / vehicle', message: 'Zubair Khan on MCM-92843: 1 × Vibratory road roller (high).', type: 'escalation', at: 19 },
    { targetRole: 'admin', ticketId: 'MIR-8839', title: 'Help requested — Specialist technician', message: 'Tariq Ahmed on MIR-8839: 1 × AJK Electricity Dept. lineman to isolate the feeder (high).', type: 'escalation', at: 6 },
    { targetRole: 'admin', ticketId: 'SUP-40201', title: 'Field worker request: Equipment issue', message: 'Ahmed Raza (worker) · high urgency — "Gas detector showing sensor fault". Review in Support Inbox (SUP-40201).', type: 'support_request', at: 3 },
    { targetRole: 'admin', ticketId: 'MCM-92846', title: 'Worker requested a job', message: 'Bilal Hussain (STREET LIGHT) asked to take MCM-92846. Approve or decline in Assignments.', type: 'claim_request', at: 1.5 },
    { targetRole: 'admin', ticketId: 'MCM-92850', title: 'Worker requested a job', message: 'Maria J. (SEWERAGE) asked to take MCM-92850. Approve or decline in Assignments.', type: 'claim_request', at: 0.5 },
    { targetRole: 'admin', ticketId: 'WORKER-APP', title: 'Worker applications pending', message: `${APPLICANTS.length} field worker applications are awaiting review in Approvals.`, type: 'worker_application', at: 1 },
  ];
  for (const n of notes) {
    const { at, ...doc } = n;
    const created = await Notification.create(doc);
    await Notification.collection.updateOne({ _id: created._id }, { $set: { createdAt: new Date(NOW - at * HOUR) } });
  }

  console.log(`[Seed] Created 1 admin, ${WORKERS.length} workers, ${APPLICANTS.length} pending applicants, ${Object.keys(citizens).length} citizens`);
  console.log(`[Seed] Created ${TICKETS.length} tickets, ${support.length} support requests and ${notes.length} notifications`);
  console.log('\nDemo logins:');
  console.log(`  ADMIN    ${admin.email} / ${PASSWORDS.admin}`);
  console.log(`  WORKER   ${ahmed.email} / ${PASSWORDS.worker}`);
  console.log(`  CITIZEN  ${arsalan.email} / ${PASSWORDS.citizen}`);
};

(async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log(`[Seed] Connected to ${mongoose.connection.name}`);
    if (process.argv.includes('--destroy')) await wipe();
    else await seed();
    await mongoose.disconnect();
    process.exit(0);
  } catch (err) {
    console.error('[Seed Error]', err);
    process.exit(1);
  }
})();
