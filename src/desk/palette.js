export const SUBJECT_COLORS = [
  '#2457e6',
  '#0f766e',
  '#7c3aed',
  '#be185d',
  '#b45309',
  '#0369a1',
  '#047857',
  '#4338ca',
  '#9d174d',
  '#374151',
];

export const SLIP_PASTELS = [
  '#ffd9d2',
  '#d5ebcb',
  '#fff0a8',
  '#d8e6ff',
  '#e6dcff',
  '#ffe1b8',
];

export function getSubjectColor(index) {
  return SUBJECT_COLORS[index % SUBJECT_COLORS.length];
}

export function getSlipPastel(index) {
  return SLIP_PASTELS[index % SLIP_PASTELS.length];
}
