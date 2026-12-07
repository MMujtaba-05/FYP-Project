// Required-gear checklists per complaint category.
// `essential` items are safety-critical: a worker must confirm them before a work session can start.

const GEAR_TEMPLATES = {
  'STREET LIGHT': [
    { key: 'helmet', label: 'Safety helmet', group: 'PPE', essential: true },
    { key: 'insulated_gloves', label: 'Insulated electrical gloves (1 kV)', group: 'PPE', essential: true },
    { key: 'voltage_tester', label: 'Voltage tester / multimeter', group: 'Tools', essential: true },
    { key: 'ladder_access', label: 'Ladder or bucket-truck access', group: 'Access', essential: true },
    { key: 'led_lamp', label: 'Replacement LED lamp / driver', group: 'Materials', essential: false },
    { key: 'cable_kit', label: 'Cable, connectors & insulation tape', group: 'Materials', essential: false },
    { key: 'cones', label: 'Traffic cones around the pole', group: 'Site safety', essential: false },
  ],
  SEWERAGE: [
    { key: 'gumboots', label: 'Waterproof gumboots', group: 'PPE', essential: true },
    { key: 'respirator', label: 'Respirator / face mask', group: 'PPE', essential: true },
    { key: 'gas_detector', label: 'Gas detector (H₂S / methane)', group: 'Safety', essential: true },
    { key: 'barricade', label: 'Barricade tape around open manhole', group: 'Site safety', essential: true },
    { key: 'sewer_rods', label: 'Sewer rods & manhole lifter', group: 'Tools', essential: false },
    { key: 'jetting', label: 'Suction / jetting tanker on call', group: 'Machinery', essential: false },
    { key: 'pipe_parts', label: 'Pipe collar clamps / spare cover', group: 'Materials', essential: false },
  ],
  GARBAGE: [
    { key: 'heavy_gloves', label: 'Heavy-duty gloves', group: 'PPE', essential: true },
    { key: 'dust_mask', label: 'Dust mask', group: 'PPE', essential: true },
    { key: 'hi_vis', label: 'High-visibility vest', group: 'PPE', essential: true },
    { key: 'brooms', label: 'Brooms, rakes & shovels', group: 'Tools', essential: false },
    { key: 'bags', label: 'Heavy garbage bags', group: 'Materials', essential: false },
    { key: 'loader', label: 'Loader / compactor truck booked', group: 'Machinery', essential: false },
    { key: 'disinfectant', label: 'Disinfectant / lime powder', group: 'Materials', essential: false },
  ],
  'ROAD REPAIR': [
    { key: 'hi_vis', label: 'High-visibility vest', group: 'PPE', essential: true },
    { key: 'helmet', label: 'Safety helmet & boots', group: 'PPE', essential: true },
    { key: 'cones', label: 'Cones / barriers & diversion sign', group: 'Site safety', essential: true },
    { key: 'asphalt', label: 'Cold-mix asphalt / concrete', group: 'Materials', essential: false },
    { key: 'compactor', label: 'Plate compactor / roller', group: 'Machinery', essential: false },
    { key: 'hand_tools', label: 'Shovel, rake & tamper', group: 'Tools', essential: false },
  ],
};

const templateFor = (category) => GEAR_TEMPLATES[category] || GEAR_TEMPLATES.GARBAGE;

// Merges saved check states onto the category template (template defines the items)
const checklistFor = (category, saved = []) => {
  const state = new Map((saved || []).map((g) => [g.key, Boolean(g.checked)]));
  return templateFor(category).map((item) => ({ ...item, checked: state.get(item.key) || false }));
};

const missingEssentials = (category, saved) => checklistFor(category, saved).filter((g) => g.essential && !g.checked);

module.exports = { GEAR_TEMPLATES, templateFor, checklistFor, missingEssentials };
