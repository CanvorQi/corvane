// Vehicle specs. Shape values are metres in local space (-z is the nose);
// circles are the collision circles along the length of the car.
const base = {
  half: 2.4, wide: 0.95, belt: 0.9, roof: 1.38, cabin: [-0.75, -0.1, 1.0, 1.6], axle: 1.5,
  circles: [1.35, -1.35], radius: 1,
  max: 44, power: 12, grip: 1, turn: 1, mass: 1, armor: 1, price: 0,
};

export const CARS = {
  vespera: { ...base, name: 'VESPERA GT', type: 'COUPE', stripes: true, max: 46, power: 13 },
  piccolo: {
    ...base, name: 'PICCOLO', type: 'CITY CAR', half: 1.7, wide: 0.8, belt: 0.92, roof: 1.45,
    cabin: [-0.85, -0.35, 1.15, 1.6], axle: 1.1, circles: [0.75, -0.75], radius: 0.92,
    max: 39, power: 13.5, grip: 1.25, turn: 1.25, mass: 0.7, armor: 1.25, price: 900,
  },
  baron: {
    ...base, name: 'BARON', type: 'EXECUTIVE SEDAN', half: 2.55, wide: 0.97, belt: 0.95, roof: 1.45,
    cabin: [-1.0, -0.35, 1.2, 1.75], max: 48, power: 12.5, mass: 1.25, armor: 0.8, turn: 0.95, price: 2500,
  },
  bastion: {
    ...base, name: 'BASTION', type: 'DELIVERY VAN', tall: true, half: 2.6, wide: 1.05, belt: 1.25, roof: 2.2,
    cabin: [-2.2, -1.7, 2.5, 2.55], axle: 1.7, circles: [1.5, 0, -1.5], radius: 1.08,
    max: 38, power: 10.5, grip: 0.85, turn: 0.9, mass: 1.9, armor: 0.45, price: 3200,
  },
  rallye: {
    ...base, name: 'RALLYE 4', type: 'RALLY HATCH', half: 2.05, wide: 0.92, belt: 0.92, roof: 1.42, spoiler: true,
    cabin: [-0.8, -0.2, 1.3, 1.85], axle: 1.3, circles: [1.05, -1.05], radius: 0.98,
    max: 47, power: 17, grip: 1.3, turn: 1.15, mass: 0.95, armor: 0.95, price: 5200,
  },
  strale: {
    ...base, name: 'STRALE', type: 'SUPERCAR', half: 2.3, wide: 1.0, belt: 0.78, roof: 1.14, spoiler: true,
    cabin: [-1.1, -0.2, 0.6, 1.7], max: 58, power: 20, grip: 1.15, turn: 1.05, mass: 0.95, armor: 1.4, price: 9500,
  },
  // Traffic only
  estate: { ...base, name: 'ESTATE', cabin: [-0.85, -0.25, 1.9, 2.25], roof: 1.42 },
  taxi: { ...base, name: 'TAXI', cabin: [-1.0, -0.35, 1.2, 1.75], roof: 1.45, taxi: true },
  police: { ...base, name: 'POLICE', cabin: [-1.0, -0.35, 1.2, 1.75], roof: 1.45, police: true, max: 45, power: 14 },
  bus: {
    ...base, name: 'CITY BUS', tall: true, half: 5, wide: 1.25, belt: 1.35, roof: 2.9, cabin: [-4.95, -4.9, 4.9, 4.95],
    axle: 3.2, circles: [3.8, 1.9, 0, -1.9, -3.8], radius: 1.22, max: 25, power: 7, mass: 4, armor: 0.3,
  },
};

export const GARAGE = ['vespera', 'piccolo', 'baron', 'bastion', 'rallye', 'strale'];
export const TRAFFIC = ['vespera', 'piccolo', 'baron', 'estate', 'taxi', 'bastion', 'piccolo', 'estate', 'bus', 'baron'];

export const PAINT = [
  [0.86, 0.62, 0.1], [0.62, 0.68, 0.74], [0.18, 0.36, 0.62], [0.2, 0.42, 0.28],
  [0.86, 0.82, 0.7], [0.46, 0.26, 0.18], [0.16, 0.16, 0.2], [0.8, 0.12, 0.1],
];
