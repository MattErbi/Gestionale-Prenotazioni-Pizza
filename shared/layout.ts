// Disposizione del locale riprodotta dalla cartina fornita (MAPPA_TAVOLI.pdf).
// Le coordinate sono nello stesso sistema della cartina originale (1308 x 922).
// `info` è la zona accanto al tavolo dove sulla cartina cartacea si scrivevano
// le prenotazioni (righe "1 ___ 2 ___"): l'app la usa per mostrare orari e persone.

export const MAP_WIDTH = 1308;
export const MAP_HEIGHT = 922;

export type Rect = { x: number; y: number; w: number; h: number };

export type TableDef = {
  id: string;
  shape: 'rect' | 'round';
  /** Per i tavoli rotondi x/y/w/h descrivono il quadrato che contiene il cerchio. */
  rect: Rect;
  info: Rect;
};

const r = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });

export const TABLES: TableDef[] = [
  // Fila in alto
  { id: '1', shape: 'rect', rect: r(400, 14, 41, 74), info: r(392, 100, 120, 64) },
  { id: '2', shape: 'rect', rect: r(559, 14, 41, 74), info: r(522, 100, 120, 64) },
  { id: '3', shape: 'rect', rect: r(710, 14, 40, 115), info: r(666, 140, 118, 64) },
  { id: '4', shape: 'rect', rect: r(836, 14, 41, 115), info: r(806, 140, 118, 64) },
  { id: '5', shape: 'rect', rect: r(961, 14, 41, 115), info: r(940, 140, 118, 64) },
  { id: '6', shape: 'rect', rect: r(1100, 14, 41, 115), info: r(1076, 140, 112, 64) },
  { id: '7', shape: 'round', rect: r(1228, 10, 60, 60), info: r(1190, 86, 116, 64) },
  { id: '8', shape: 'round', rect: r(1228, 200, 60, 60), info: r(1190, 276, 116, 64) },
  // Seconda fila
  { id: '12', shape: 'rect', rect: r(523, 230, 43, 40), info: r(462, 276, 120, 64) },
  { id: '11', shape: 'rect', rect: r(668, 230, 41, 40), info: r(614, 276, 118, 64) },
  { id: '10', shape: 'rect', rect: r(811, 230, 41, 40), info: r(762, 276, 118, 64) },
  { id: '9', shape: 'rect', rect: r(966, 230, 41, 40), info: r(914, 276, 118, 64) },
  // Zona centrale
  { id: 'M1', shape: 'rect', rect: r(630, 379, 196, 41), info: r(622, 436, 120, 64) },
  { id: 'M2', shape: 'rect', rect: r(857, 379, 197, 41), info: r(852, 436, 120, 64) },
  { id: 'M3', shape: 'rect', rect: r(751, 541, 41, 196), info: r(803, 545, 116, 64) },
  // Zona sinistra
  { id: '20', shape: 'rect', rect: r(32, 435, 45, 45), info: r(4, 500, 116, 64) },
  { id: '21', shape: 'rect', rect: r(168, 435, 46, 45), info: r(128, 358, 116, 64) },
  { id: '22', shape: 'rect', rect: r(383, 380, 43, 45), info: r(338, 436, 116, 64) },
  { id: '23', shape: 'rect', rect: r(328, 605, 45, 46), info: r(310, 666, 116, 64) },
  { id: '24', shape: 'rect', rect: r(328, 786, 45, 46), info: r(312, 848, 116, 64) },
  // Fila in basso
  { id: 'B1', shape: 'round', rect: r(854, 731, 52, 52), info: r(800, 664, 116, 64) },
  { id: 'B2', shape: 'round', rect: r(984, 731, 52, 52), info: r(926, 664, 116, 64) },
  { id: 'B3', shape: 'round', rect: r(1094, 731, 52, 52), info: r(1050, 664, 116, 64) },
  { id: 'B4', shape: 'round', rect: r(1214, 731, 52, 52), info: r(1174, 664, 116, 64) },
];

/** Muri / separazioni (barre nere della cartina). */
export const WALLS: Rect[] = [
  r(358, 0, 22, 348), // muro verticale in alto a sinistra
  r(0, 325, 380, 23), // muro orizzontale in alto a sinistra
  r(516, 345, 538, 23), // separazione sotto i tavoli 9-12
  r(1156, 345, 152, 23), // separazione sotto il tavolo 8
  r(504, 545, 233, 22), // muro a L centrale (orizzontale)
  r(504, 545, 23, 175), // muro a L centrale (verticale)
  r(0, 598, 298, 23), // muro in basso a sinistra (orizzontale)
  r(276, 598, 22, 324), // muro in basso a sinistra (verticale)
  r(747, 800, 561, 23), // muro in basso
];

export const TABLE_IDS = TABLES.map((t) => t.id);

export function isValidTable(id: string): boolean {
  return TABLE_IDS.includes(id);
}
