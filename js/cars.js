// Vehicle specs. Shape values are metres in local space (-z is the nose);
// circles are the collision circles along the length of the car.
// Makes and models are fictional: they borrow the mood of classic European cars, never a real name, badge or grille.
//
// look: nose/tail are roof-line points [distance from that end, height]; win lists the side windows as
// fractions of the cabin length, everything between them is pillar.
const base = {
  half: 2.4, wide: 0.95, belt: 0.9, roof: 1.38, cabin: [-0.75, -0.1, 1.0, 1.6], axle: 1.5,
  circles: [1.35, -1.35], radius: 1,
  max: 44, power: 12, grip: 1, turn: 1, mass: 1, armor: 1, price: 0,
};
const look = {
  nose: [[0, 0.5], [0.06, 0.8], [0.25, 0.85]], tail: [[0.3, 0.88], [0.05, 0.82], [0, 0.5]],
  taper: 0.1, shoulder: 0.92, tumble: 0.16, win: [[0.08, 0.5], [0.55, 0.9]], doors: 2,
  lamps: 'round', grille: 'bar', rear: 'rect', bumper: 'chrome', rim: 'steel',
};

const BARON = {
  half: 2.5, wide: 0.95, belt: 0.93, roof: 1.44, cabin: [-0.95, -0.35, 1.05, 1.7], axle: 1.5,
  look: {
    ...look, nose: [[0, 0.5], [0.05, 0.84], [0.2, 0.88]], tail: [[0.25, 0.9], [0.04, 0.84], [0, 0.5]],
    doors: 4, win: [[0.08, 0.47], [0.51, 0.86]], lamps: 'rect', grille: 'upright', rear: 'wide', rim: 'cap', trim: 'chrome',
  },
};

export const CARS = {
  vespera: {
    ...base, brand: 'OSTEN', name: 'VESPERA GT', type: 'COUPE', half: 2.3, axle: 1.4, cabin: [-0.65, 0.05, 0.85, 1.65], max: 46, power: 13,
    look: { ...look, win: [[0.1, 0.58], [0.63, 0.86]], lamps: 'twin', rear: 'round', bumper: 'chrome', rim: 'alloy', stripes: true },
  },
  piccolo: {
    ...base, brand: 'FIORA', name: 'PICCOLO', type: 'CITY CAR', half: 1.7, wide: 0.78, belt: 0.92, roof: 1.45,
    cabin: [-0.75, -0.3, 0.75, 1.3], axle: 1.1, circles: [0.75, -0.75], radius: 0.92,
    max: 39, power: 13.5, grip: 1.25, turn: 1.25, mass: 0.7, armor: 1.25, price: 900,
    look: {
      ...look, nose: [[0, 0.48], [0.05, 0.7], [0.3, 0.84]], tail: [[0.25, 0.86], [0.05, 0.7], [0, 0.48]], taper: 0.16, shoulder: 0.87,
      grille: 'none', rear: 'small', rim: 'cap', canvas: true,
    },
  },
  petit: {
    ...base, brand: 'RIVAUD', name: 'PETIT 7', type: 'SUPERMINI', half: 1.82, wide: 0.82, belt: 0.92, roof: 1.42,
    cabin: [-0.7, -0.1, 1.15, 1.76], axle: 1.22, circles: [0.85, -0.85], radius: 0.93,
    max: 41, power: 13, grip: 1.2, turn: 1.2, mass: 0.75, armor: 1.15, price: 1300,
    look: { ...look, nose: [[0, 0.5], [0.08, 0.78], [0.22, 0.84]], tail: [[0.03, 0.86], [0, 0.5]], lamps: 'rect', grille: 'slot', rear: 'tall', bumper: 'grey', win: [[0.1, 0.54], [0.59, 0.84]] },
  },
  takt: {
    ...base, brand: 'VOLKER', name: 'TAKT S', type: 'HOT HATCH', half: 1.92, wide: 0.86, belt: 0.92, roof: 1.42,
    cabin: [-0.72, -0.15, 1.35, 1.86], axle: 1.25, circles: [0.95, -0.95], radius: 0.95,
    max: 45, power: 15, grip: 1.2, turn: 1.12, mass: 0.85, armor: 1.1, price: 1900,
    look: { ...look, nose: [[0, 0.5], [0.05, 0.82], [0.12, 0.85]], tail: [[0.03, 0.86], [0, 0.5]], rear: 'wide', bumper: 'black', rim: 'alloy', trim: 'black', line: [0.95, 0.75, 0.1], win: [[0.09, 0.5], [0.55, 0.82]] },
  },
  alva: {
    ...base, brand: 'NORDVIK', name: 'ALVA', type: 'FAMILY ESTATE', half: 2.45, wide: 0.95, belt: 0.95, roof: 1.46,
    cabin: [-0.8, -0.3, 2.1, 2.36], axle: 1.42, max: 42, power: 11.5, grip: 1.05, mass: 1.35, armor: 0.65, price: 2200,
    look: { ...look, nose: [[0, 0.5], [0.04, 0.86], [0.12, 0.9]], tail: [[0.04, 0.9], [0, 0.5]], taper: 0.05, doors: 4, win: [[0.07, 0.34], [0.38, 0.64], [0.68, 0.94]], lamps: 'rect', grille: 'framed', rear: 'tall', bumper: 'black', trim: 'black', rack: true },
  },
  baron: {
    ...base, ...BARON, brand: 'MARSTEN', name: 'BARON', type: 'EXECUTIVE SEDAN',
    max: 48, power: 12.5, mass: 1.25, armor: 0.8, turn: 0.95, price: 2500,
  },
  bastion: {
    ...base, brand: 'VOLKER', name: 'BASTION', type: 'DELIVERY VAN', tall: true, half: 2.45, wide: 1.0, belt: 1.2, roof: 2.15,
    cabin: [-2.2, -1.75, 2.36, 2.42], axle: 1.5, circles: [1.5, 0, -1.5], radius: 1.08,
    max: 38, power: 10.5, grip: 0.85, turn: 0.9, mass: 1.9, armor: 0.45, price: 3200,
    look: { ...look, nose: [[0, 0.5], [0.05, 0.9], [0.18, 1.17]], tail: [[0.02, 1.18], [0, 0.5]], shoulder: 0.97, tumble: 0.1, win: [[0.05, 0.25]], lamps: 'round', grille: 'slot', rear: 'tall', bumper: 'grey', rim: 'cap', twoTone: true },
  },
  nuage: {
    ...base, brand: 'CLAIRON', name: 'NUAGE', type: 'GRAND TOURER', half: 2.45, wide: 0.93, belt: 0.88, roof: 1.4,
    cabin: [-0.95, -0.25, 0.95, 1.85], axle: 1.5, max: 49, power: 12.5, grip: 1.2, turn: 0.98, mass: 1.15, armor: 0.85, price: 3600,
    look: { ...look, nose: [[0, 0.44], [0.1, 0.62], [0.6, 0.82]], tail: [[0.4, 0.82], [0.05, 0.66], [0, 0.46]], taper: 0.2, shoulder: 0.88, tumble: 0.2, doors: 4, win: [[0.09, 0.45], [0.48, 0.76]], lamps: 'covered', grille: 'none', rear: 'small', rim: 'cap', pale: true, skirt: true, trim: 'chrome' },
  },
  sprint: {
    ...base, brand: 'BAUMER', name: 'SPRINT 6', type: 'SPORTS SEDAN', half: 2.2, wide: 0.9, belt: 0.92, roof: 1.4,
    cabin: [-0.7, -0.05, 1.05, 1.6], axle: 1.35, circles: [1.2, -1.2], radius: 0.97,
    max: 50, power: 15.5, grip: 1.12, turn: 1.1, mass: 1, armor: 1, price: 4200,
    look: { ...look, nose: [[0, 0.5], [0.02, 0.84], [0.15, 0.87]], tail: [[0.25, 0.9], [0.03, 0.84], [0, 0.5]], win: [[0.09, 0.52], [0.57, 0.86]], lamps: 'twin', grille: 'twin', rear: 'wide', bumper: 'body', rim: 'cross', trim: 'black', spoiler: 'lip', dam: true },
  },
  rallye: {
    ...base, brand: 'LANZARA', name: 'RALLYE 4', type: 'RALLY HATCH', half: 2.0, wide: 0.92, belt: 0.93, roof: 1.42,
    cabin: [-0.72, -0.15, 1.4, 1.9], axle: 1.3, circles: [1.05, -1.05], radius: 0.98,
    max: 47, power: 17, grip: 1.3, turn: 1.15, mass: 0.95, armor: 0.95, price: 5200,
    look: { ...look, nose: [[0, 0.5], [0.04, 0.83], [0.12, 0.86]], tail: [[0.03, 0.88], [0, 0.5]], shoulder: 0.9, doors: 4, win: [[0.09, 0.44], [0.48, 0.8]], lamps: 'twin', rear: 'rect', bumper: 'body', rim: 'white', flare: true, spoiler: 'roof', scoop: true, fogs: true, livery: true, dam: true },
  },
  komet: {
    ...base, brand: 'PFEIL', name: 'KOMET', type: 'REAR-ENGINED SPORTS', half: 2.1, wide: 0.92, belt: 0.88, roof: 1.3,
    cabin: [-0.7, -0.05, 0.55, 1.6], axle: 1.25, circles: [1.1, -1.1], radius: 0.97,
    max: 54, power: 18, grip: 1.12, turn: 1.18, mass: 0.95, armor: 1.2, price: 7200,
    look: { ...look, nose: [[0, 0.46], [0.08, 0.66], [0.5, 0.83]], tail: [[0.4, 0.84], [0.06, 0.68], [0, 0.46]], taper: 0.18, shoulder: 0.87, tumble: 0.2, win: [[0.1, 0.52], [0.56, 0.76]], grille: 'none', rear: 'band', bumper: 'body', rim: 'alloy', flare: true, spoiler: 'duck' },
  },
  strale: {
    ...base, brand: 'FULGARI', name: 'STRALE', type: 'SUPERCAR', half: 2.25, wide: 1.0, belt: 0.86, roof: 1.14,
    cabin: [-1.05, -0.1, 0.5, 1.5], axle: 1.4, max: 58, power: 20, grip: 1.15, turn: 1.05, mass: 0.95, armor: 1.4, price: 9500,
    look: { ...look, nose: [[0, 0.42], [0.06, 0.58], [0.8, 0.82]], tail: [[0.3, 0.9], [0.03, 0.88], [0, 0.45]], taper: 0.12, shoulder: 0.9, tumble: 0.24, win: [[0.12, 0.6]], lamps: 'slim', grille: 'low', rear: 'band', bumper: 'none', rim: 'alloy', flare: true, spoiler: 'wing', vents: true },
  },
  wren: {
    ...base, brand: 'ASHBY', name: 'WREN S', type: 'BRITISH MINI', half: 1.62, wide: 0.8, belt: 0.88, roof: 1.32,
    cabin: [-0.68, -0.32, 1.0, 1.35], axle: 1.08, circles: [0.7, -0.7], radius: 0.92,
    max: 41, power: 14, grip: 1.35, turn: 1.25, mass: 0.68, armor: 1.3, price: 1100,
    look: { ...look, nose: [[0, 0.5], [0.05, 0.78], [0.2, 0.84]], tail: [[0.05, 0.84], [0, 0.5]], taper: 0.12, shoulder: 0.9, win: [[0.09, 0.54], [0.59, 0.88]], rear: 'small', rim: 'white', stripes: true, fogs: true },
  },
  brisa: {
    ...base, brand: 'MONTERA', name: 'BRISA', type: 'SPANISH HATCH', half: 1.86, wide: 0.84, belt: 0.91, roof: 1.4,
    cabin: [-0.74, -0.12, 1.2, 1.78], axle: 1.23, circles: [0.9, -0.9], radius: 0.94,
    max: 43, power: 13.5, grip: 1.22, turn: 1.14, mass: 0.8, armor: 1.1, price: 1600,
    look: { ...look, nose: [[0, 0.5], [0.06, 0.8], [0.16, 0.84]], tail: [[0.03, 0.86], [0, 0.5]], doors: 4, win: [[0.09, 0.44], [0.48, 0.82]], lamps: 'rect', grille: 'slot', rear: 'rect', bumper: 'black', rim: 'cross', trim: 'black', line: [0.86, 0.16, 0.12] },
  },
  corsaro: {
    ...base, brand: 'VERANO', name: 'CORSARO', type: 'ITALIAN SALOON', half: 2.18, wide: 0.89, belt: 0.91, roof: 1.4,
    cabin: [-0.75, -0.12, 1.0, 1.6], axle: 1.34, circles: [1.2, -1.2], radius: 0.97,
    max: 47, power: 14.5, grip: 1.15, turn: 1.1, mass: 1, armor: 1.05, price: 2900,
    look: { ...look, nose: [[0, 0.5], [0.05, 0.8], [0.25, 0.86]], tail: [[0.2, 0.89], [0.03, 0.85], [0, 0.5]], doors: 4, win: [[0.09, 0.47], [0.51, 0.85]], lamps: 'twin', grille: 'framed', rear: 'wide', rim: 'alloy' },
  },
  skylark: {
    ...base, brand: 'ASHBY', name: 'SKYLARK', type: 'BRITISH ROADSTER', half: 2.0, wide: 0.84, belt: 0.84, roof: 1.24,
    cabin: [-0.35, 0.05, 0.75, 1.15], axle: 1.24, circles: [1.05, -1.05], radius: 0.94,
    max: 48, power: 15, grip: 1.1, turn: 1.22, mass: 0.8, armor: 1.3, price: 3900,
    look: { ...look, nose: [[0, 0.48], [0.07, 0.72], [0.4, 0.8]], tail: [[0.35, 0.8], [0.06, 0.72], [0, 0.48]], taper: 0.16, shoulder: 0.88, win: [[0.12, 0.8]], rear: 'round', rim: 'cross', trim: 'chrome', canvas: true },
  },
  falk: {
    ...base, brand: 'NORDVIK', name: 'FALK TURBO', type: 'SWEDISH COUPE', half: 2.3, wide: 0.91, belt: 0.93, roof: 1.42,
    cabin: [-0.7, -0.2, 1.0, 1.95], axle: 1.38, circles: [1.28, -1.28], radius: 0.98,
    max: 51, power: 16, grip: 1.12, turn: 1.03, mass: 1.15, armor: 0.8, price: 4700,
    look: { ...look, nose: [[0, 0.5], [0.08, 0.8], [0.3, 0.87]], tail: [[0.15, 0.9], [0.03, 0.86], [0, 0.5]], win: [[0.08, 0.48], [0.53, 0.78]], lamps: 'rect', grille: 'framed', rear: 'band', bumper: 'black', rim: 'alloy', trim: 'black', spoiler: 'lip' },
  },
  magnate: {
    ...base, brand: 'HOLLOWAY', name: 'MAGNATE', type: 'BRITISH LIMOUSINE', half: 2.65, wide: 1.0, belt: 0.97, roof: 1.5,
    cabin: [-0.9, -0.4, 1.25, 1.8], axle: 1.62, circles: [1.6, 0, -1.6], radius: 1.04,
    max: 50, power: 13.5, grip: 1.05, turn: 0.92, mass: 1.6, armor: 0.5, price: 6100,
    look: { ...look, nose: [[0, 0.52], [0.04, 0.88], [0.2, 0.93]], tail: [[0.3, 0.93], [0.05, 0.86], [0, 0.52]], taper: 0.08, doors: 4, win: [[0.08, 0.46], [0.5, 0.86]], lamps: 'twin', grille: 'upright', rear: 'tall', rim: 'cap', trim: 'chrome', twoTone: true },
  },
  notturna: {
    ...base, brand: 'FULGARI', name: 'NOTTURNA', type: 'V12 GRAND TOURER', half: 2.35, wide: 0.96, belt: 0.87, roof: 1.27,
    cabin: [-0.45, 0.2, 0.8, 1.85], axle: 1.42, circles: [1.32, -1.32], radius: 1,
    max: 56, power: 18.5, grip: 1.18, turn: 1.04, mass: 1.1, armor: 1.1, price: 8300,
    look: { ...look, nose: [[0, 0.44], [0.08, 0.64], [0.6, 0.82]], tail: [[0.25, 0.86], [0.04, 0.8], [0, 0.46]], taper: 0.16, shoulder: 0.88, tumble: 0.21, win: [[0.12, 0.56], [0.61, 0.78]], lamps: 'covered', grille: 'low', rear: 'round', bumper: 'body', rim: 'alloy', vents: true },
  },
  // Traffic only
  quadro: {
    ...base, brand: 'FIORA', name: 'QUADRO', half: 1.75, wide: 0.8, belt: 0.95, roof: 1.48, cabin: [-0.75, -0.35, 1.45, 1.7], axle: 1.15,
    circles: [0.8, -0.8], radius: 0.92, mass: 0.7,
    look: { ...look, nose: [[0, 0.5], [0.02, 0.83], [0.1, 0.87]], tail: [[0.02, 0.9], [0, 0.5]], taper: 0.05, lamps: 'rect', grille: 'slot', rear: 'tall', bumper: 'grey', win: [[0.07, 0.52], [0.57, 0.92]] },
  },
  estate: {
    ...base, brand: 'OSTEN', name: 'KURIER', half: 2.2, wide: 0.88, belt: 0.92, roof: 1.42, cabin: [-0.8, -0.25, 1.75, 2.12], axle: 1.35,
    look: { ...look, tail: [[0.04, 0.88], [0, 0.5]], doors: 4, win: [[0.08, 0.36], [0.4, 0.64], [0.68, 0.92]], lamps: 'rect', rear: 'tall' },
  },
  taxi: { ...base, ...BARON, brand: 'MARSTEN', name: 'TAXI', taxi: true },
  police: {
    ...base, brand: 'OSTEN', name: 'POLICE', police: true, half: 2.35, wide: 0.93, belt: 0.92, roof: 1.42, cabin: [-0.9, -0.3, 1.05, 1.6], axle: 1.42, max: 45, power: 14,
    look: { ...look, doors: 4, win: [[0.08, 0.47], [0.51, 0.87]], lamps: 'rect', rear: 'wide', bumper: 'black', rim: 'steel' },
  },
  bus: {
    ...base, brand: 'MARSTEN', name: 'CITY BUS', tall: true, half: 5, wide: 1.25, belt: 1.35, roof: 2.9, cabin: [-4.94, -4.86, 4.86, 4.92],
    axle: 3.2, circles: [3.8, 1.9, 0, -1.9, -3.8], radius: 1.22, max: 25, power: 7, mass: 4, armor: 0.3,
    look: {
      ...look, nose: [[0, 0.6], [0.03, 1.3]], tail: [[0.03, 1.3], [0, 0.6]], taper: 0.03, shoulder: 0.99, tumble: 0.06, doors: 0, rear: 'tall', bumper: 'black', pale: true,
      win: [[0.01, 0.12], [0.135, 0.245], [0.26, 0.37], [0.385, 0.495], [0.51, 0.62], [0.635, 0.745], [0.76, 0.87], [0.885, 0.985]],
    },
  },
};

export const GARAGE = [
  'vespera', 'piccolo', 'wren', 'petit', 'brisa', 'takt', 'alva', 'baron', 'corsaro', 'bastion',
  'nuage', 'skylark', 'sprint', 'falk', 'rallye', 'magnate', 'komet', 'notturna', 'strale',
];
export const TRAFFIC = [
  'petit', 'baron', 'quadro', 'brisa', 'taxi', 'takt', 'bastion', 'wren', 'alva', 'bus',
  'nuage', 'corsaro', 'sprint', 'estate', 'skylark', 'taxi', 'falk', 'brisa', 'magnate', 'piccolo',
];

export const PAINT = [
  [0.86, 0.62, 0.1], [0.62, 0.68, 0.74], [0.18, 0.36, 0.62], [0.2, 0.42, 0.28],
  [0.86, 0.82, 0.7], [0.46, 0.26, 0.18], [0.16, 0.16, 0.2], [0.8, 0.12, 0.1],
];
