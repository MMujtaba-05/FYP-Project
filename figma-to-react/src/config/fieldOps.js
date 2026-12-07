// Field-operations vocabulary shared by the worker screens. Values must match the API validation.

export const URGENCY_OPTIONS = [
  { value: 'low', label: 'Low', cls: 'bg-slate-50 text-slate-600 border-slate-200' },
  { value: 'medium', label: 'Medium', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  { value: 'high', label: 'High', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  { value: 'critical', label: 'Critical', cls: 'bg-red-50 text-red-700 border-red-200' },
];
export const urgencyClass = (u) => URGENCY_OPTIONS.find((o) => o.value === u)?.cls || URGENCY_OPTIONS[1].cls;

// "Request help" — what a worker on site can ask dispatch for. Resource suggestions depend on the job category.
export const HELP_CATEGORIES = [
  {
    value: 'crew',
    label: 'Additional crew',
    hint: 'The job needs more hands than the assigned team (heavy load, large area, time-critical).',
    resources: { default: ['General labourers', 'Skilled technicians'], GARBAGE: ['Sanitation workers'], 'ROAD REPAIR': ['Asphalt crew'] },
  },
  {
    value: 'machinery',
    label: 'Machinery / vehicle',
    hint: 'A machine is required that the crew does not carry.',
    resources: {
      SEWERAGE: ['Suction / jetting tanker', 'Mini excavator', 'Dewatering pump'],
      GARBAGE: ['Garbage compactor truck', 'Front loader', 'Tractor trolley'],
      'STREET LIGHT': ['Bucket (cherry-picker) truck', 'Crane truck for pole replacement'],
      'ROAD REPAIR': ['Vibratory road roller', 'Mini excavator', 'Asphalt tipper'],
      default: ['Utility vehicle'],
    },
  },
  {
    value: 'specialist',
    label: 'Specialist technician',
    hint: 'Work outside the crew\'s skills or authority (utility isolation, structural check).',
    resources: {
      'STREET LIGHT': ['AJK Electricity Dept. lineman to isolate the feeder', 'Senior electrician'],
      SEWERAGE: ['Water supply division engineer', 'Confined-space entry team'],
      'ROAD REPAIR': ['Structural / civil engineer'],
      default: ['Senior supervisor'],
    },
  },
  {
    value: 'safety',
    label: 'Traffic police / site security',
    hint: 'Traffic must be diverted or the crew is facing an unsafe crowd.',
    resources: { default: ['Traffic police for diversion', 'Site security'] },
  },
  {
    value: 'medical',
    label: 'Medical emergency',
    hint: 'Someone on site is injured or unwell. Always sent as CRITICAL.',
    resources: { default: ['Rescue 1122 ambulance', 'First-aid responder'] },
  },
];
export const helpResourcesFor = (helpCategory, ticketCategory) => {
  const c = HELP_CATEGORIES.find((h) => h.value === helpCategory);
  return c ? c.resources[ticketCategory] || c.resources.default || [] : [];
};

export const IMPEDIMENT_CATEGORIES = [
  { value: 'road_blocked', label: 'Road blocked / heavy traffic' },
  { value: 'utility_clash', label: 'Utility clash (gas, power, telecom lines)' },
  { value: 'weather', label: 'Unsafe weather (rain, storm)' },
  { value: 'access_denied', label: 'Access denied by property owner' },
  { value: 'material_shortage', label: 'Material / spare parts shortage' },
  { value: 'safety_hazard', label: 'Safety hazard on site' },
  { value: 'other', label: 'Other' },
];

export const HELP_LABEL = Object.fromEntries(HELP_CATEGORIES.map((c) => [c.value, c.label]));
export const IMPEDIMENT_LABEL = Object.fromEntries(IMPEDIMENT_CATEGORIES.map((c) => [c.value, c.label]));

// Fleet Operations = the municipal vehicle & machinery pool (dispatch, breakdowns, fuel, crew transport)
export const FLEET_VEHICLES = [
  'Garbage compactor truck',
  'Tractor trolley',
  'Front loader',
  'Suction / jetting tanker',
  'Water bowser',
  'Bucket (cherry-picker) truck',
  'Mini excavator',
  'Road roller',
  'Asphalt tipper',
  'Crew van',
  'Motorbike (patrol)',
];
export const FLEET_NEEDS = [
  { value: 'dispatch', label: 'Send a vehicle / machine to my site' },
  { value: 'breakdown', label: 'My vehicle broke down' },
  { value: 'fuel', label: 'Fuel or maintenance needed' },
  { value: 'transport', label: 'Crew / material transport' },
];

// Equipment issues reported to management (appear in the admin Support Inbox → Field Workers)
export const EQUIPMENT_ISSUES = [
  { value: 'broken', label: 'Broken / damaged' },
  { value: 'new_required', label: 'New equipment required' },
  { value: 'maintenance', label: 'Needs maintenance / calibration' },
  { value: 'lost', label: 'Lost / stolen' },
];
export const EQUIPMENT_SUGGESTIONS = [
  'Safety helmet',
  'High-visibility vest',
  'Insulated electrical gloves (1 kV)',
  'Heavy-duty gloves',
  'Gas detector (H₂S / methane)',
  'Respirator / face mask',
  'Waterproof gumboots',
  'Voltage tester / multimeter',
  'Ladder',
  'Sewer rods',
  'Traffic cones / barriers',
  'Plate compactor',
  'Mobile phone / radio',
];

// Typical on-site work time per category (used for schedule ETAs)
export const JOB_MINUTES = { 'STREET LIGHT': 45, SEWERAGE: 90, GARBAGE: 60, 'ROAD REPAIR': 120 };
