// Praline catalogue. `shape` decides which box cavities a praline fits.
// `code` is a single character used to encode designs in share links — never reuse/change codes.
// `art` drives the procedural renderer (src/render/sprites.js). Later each flavour can get a
// real cut-out photo via `photo: '/assets/pralines/<id>.png'`, which overrides the procedural art.

export const FLAVORS = [
  { id: 'pistachio', code: 'a', name: 'Pistachio', shape: 'leaf', alcohol: false, nuts: true,
    desc: 'Pistachio praliné in a green shell with gold veins.' },
  { id: 'mango', code: 'b', name: 'Mango', shape: 'leaf', alcohol: false, nuts: false,
    desc: 'Mango ganache with a sunset-coloured shell.' },
  { id: 'orange-cointreau', code: 'c', name: 'Orange Cointreau', shape: 'leaf', alcohol: true, nuts: false,
    desc: 'Dark ganache with Cointreau orange liqueur.' },
  { id: 'raspberry', code: 'd', name: 'Raspberry', shape: 'leaf', alcohol: false, nuts: false,
    desc: 'Raspberry jam and dark ganache.' },
  { id: 'heart-feuilletine', code: 'e', name: 'Heart Feuilletine', shape: 'heart', alcohol: false, nuts: true,
    desc: 'Crunchy feuilletine and hazelnut praliné in a red heart.' },
  { id: 'dark-primo', code: 'f', name: 'Dark Primo', shape: 'square', alcohol: false, nuts: false,
    desc: 'Intense dark chocolate ganache.' },
  { id: 'dark-valrhona', code: 'g', name: 'Dark Valrhona', shape: 'square', alcohol: true, nuts: false,
    desc: 'Valrhona dark ganache with a hint of liqueur.' },
  { id: 'hazelnut', code: 'h', name: 'Hazelnut', shape: 'round', alcohol: false, nuts: true,
    desc: 'Roasted hazelnut praliné with crunchy bits.' },
  { id: 'salted-caramel', code: 'i', name: 'Salted Caramel', shape: 'round', alcohol: false, nuts: false,
    desc: 'Soft salted butter caramel.' },
  { id: 'baileys', code: 'j', name: 'Baileys', shape: 'round', alcohol: true, nuts: false,
    desc: 'Baileys Irish cream ganache.' },
  { id: 'coconut', code: 'k', name: 'Coconut', shape: 'round', alcohol: false, nuts: false,
    desc: 'Coconut ganache in a white & dark shell.' },
  { id: 'milky-crunchy', code: 'l', name: 'Milky Crunchy', shape: 'round', alcohol: false, nuts: true,
    desc: 'Milk chocolate with crispy wafer.' },
  { id: 'mochachino', code: 'm', name: 'Mochachino', shape: 'pyramid', alcohol: false, nuts: false,
    desc: 'Coffee & milk chocolate pyramid.' },
];

export const FLAVOR_BY_ID = Object.fromEntries(FLAVORS.map((f) => [f.id, f]));
export const FLAVOR_BY_CODE = Object.fromEntries(FLAVORS.map((f) => [f.code, f]));

// Which praline shapes fit into which cavity shape.
export const SLOT_ACCEPTS = {
  round: ['round', 'pyramid'],
  leaf: ['leaf'],
  heart: ['heart'],
  square: ['square'],
  cup: ['round', 'pyramid', 'leaf', 'heart', 'square'],
};

export const SLOT_LABEL = {
  round: 'round',
  leaf: 'leaf',
  heart: 'heart',
  square: 'square',
  cup: 'paper cup',
};

export function fits(slotShape, flavor) {
  return !!flavor && SLOT_ACCEPTS[slotShape]?.includes(flavor.shape);
}

// Natural praline footprint in box units (the insert is ~1000 units wide).
export const PRALINE_SIZE = {
  round: { w: 80, h: 80 },
  leaf: { w: 64, h: 104 },
  heart: { w: 86, h: 78 },
  square: { w: 66, h: 50 },
  pyramid: { w: 72, h: 72 },
};
