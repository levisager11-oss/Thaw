// Thaw's achievements on Toki. toki.json lists the same ones (tests/net.test.ts checks they match);
// src/toki.ts decides when each is earned.

export interface Achievement {
  id: string;             // what toki.achievement() is called with
  name: string;           // at most 40 characters
  name_de: string;
  description: string;    // one line, at most 120 characters
  description_de: string;
  icon: string;           // one emoji
}

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first-block', name: 'First block', name_de: 'Erster Block', description: 'Cut your first block of ice.', description_de: 'Schneide deinen ersten Eisblock.', icon: '🧊' },
  { id: 'first-find', name: 'What is that?', name_de: 'Was ist denn das?', description: 'Free something that was frozen in the ice.', description_de: 'Befreie etwas, das im Eis eingefroren war.', icon: '🐟' },
  { id: 'first-sale', name: 'Open for business', name_de: 'Geschäft eröffnet', description: 'Sell a sled load at the cabin.', description_de: 'Verkaufe eine Schlittenladung bei der Hütte.', icon: '🪙' },
  { id: 'fell-in', name: 'Refreshing', name_de: 'Erfrischend', description: 'Skate into open water.', description_de: 'Fahr ins offene Wasser.', icon: '💦' },
  { id: 'first-order', name: 'Special delivery', name_de: 'Sonderlieferung', description: 'Bring the buyer everything on one of the order tags.', description_de: 'Bring dem Käufer alles, was auf einem seiner Auftragszettel steht.', icon: '🏷️' },
  { id: 'star', name: 'Wish granted', name_de: 'Wunsch erfüllt', description: 'Catch a fallen star before it fades.', description_de: 'Fang eine Sternschnuppe, bevor sie erlischt.', icon: '🌠' },
  { id: 'swept-10', name: 'Tidy', name_de: 'Ordentlich', description: 'Sweep a tenth of the lake’s snow away.', description_de: 'Wisch einen Zehntel des Schnees vom See.', icon: '🧹' },
  { id: 'tool-saw', name: 'Hand saw', name_de: 'Handsäge', description: 'Buy the hand saw.', description_de: 'Kauf die Handsäge.', icon: '🪚' },
  { id: 'spin-360', name: 'Full turn', name_de: 'Ganze Drehung', description: 'Land a clean 360 spin.', description_de: 'Lande eine saubere 360-Grad-Drehung.', icon: '🌀' },
  { id: 'long-drift', name: 'Sideways', name_de: 'Seitwärts', description: 'Hold one drift for 60 metres.', description_de: 'Halte einen Drift 60 Meter lang.', icon: '⛸️' },
  { id: 'gap-jump', name: 'Mind the gap', name_de: 'Vorsicht, Loch', description: 'Jump over open water.', description_de: 'Spring über offenes Wasser.', icon: '🦘' },
  { id: 'flow-5', name: 'In the flow', name_de: 'Im Fluss', description: 'Reach a flow of 5×.', description_de: 'Erreiche einen Flow von 5×.', icon: '✨' },
  { id: 'tool-auger', name: 'Ice auger', name_de: 'Eisbohrer', description: 'Buy the ice auger.', description_de: 'Kauf den Eisbohrer.', icon: '🔩' },
  { id: 'first-crew', name: 'Many hands', name_de: 'Viele Hände', description: 'Set up your first harvest crew.', description_de: 'Stell deine erste Erntemannschaft auf.', icon: '⛺' },
  { id: 'co-op', name: 'Company on the ice', name_de: 'Gesellschaft auf dem Eis', description: 'Skate on the same lake as a friend.', description_de: 'Fahr mit einem Freund auf demselben See.', icon: '🤝' },
  { id: 'tool-chainsaw', name: 'Chainsaw', name_de: 'Kettensäge', description: 'Buy the chainsaw.', description_de: 'Kauf die Kettensäge.', icon: '⚙️' },
  { id: 'five-stations', name: 'Ice works', name_de: 'Eiswerk', description: 'Have five crews, machines or lamps at work on your lake.', description_de: 'Lass fünf Mannschaften, Maschinen oder Lampen auf deinem See arbeiten.', icon: '🏭' },
  { id: 'swept-50', name: 'Half a lake', name_de: 'Ein halber See', description: 'Sweep half of the lake’s snow away.', description_de: 'Wisch die Hälfte des Schnees vom See.', icon: '❄️' },
  { id: 'tool-drill', name: 'Hot-water drill', name_de: 'Heisswasserbohrer', description: 'Buy the hot-water drill.', description_de: 'Kauf den Heisswasserbohrer.', icon: '♨️' },
  { id: 'first-lock', name: 'She moves', name_de: 'Sie bewegt sich', description: 'Cut the first piece of ancient ice from the ship’s hull.', description_de: 'Schneide das erste Stück uraltes Eis vom Rumpf des Schiffs.', icon: '⚓' },
  { id: 'all-pages', name: 'The whole story', name_de: 'Die ganze Geschichte', description: 'Find all six pages of the ship’s log.', description_de: 'Finde alle sechs Seiten des Logbuchs.', icon: '📖' },
  { id: 'all-finds', name: 'Curator', name_de: 'Die ganze Sammlung', description: 'Take one of every kind of find out of the ice.', description_de: 'Hol von jeder Art Fund eines aus dem Eis.', icon: '🗃️' },
  { id: 'tool-rig', name: 'Cutting rig', name_de: 'Schneidrahmen', description: 'Buy the cutting rig.', description_de: 'Kauf den Schneidrahmen.', icon: '🛠️' },
  { id: 'ship-free', name: 'Spring', name_de: 'Frühling', description: 'Free the ship.', description_de: 'Befreie das Schiff.', icon: '🌸' },
  // the two lakes of version 2.0
  { id: 'tarn-open', name: 'Thin air', name_de: 'Dünne Luft', description: 'Skate on High Tarn, the mountain lake.', description_de: 'Fahr auf High Tarn, dem Bergsee.', icon: '🏔️' },
  { id: 'bay-open', name: 'Salt in the air', name_de: 'Salz in der Luft', description: 'Skate on Whalebone Bay, the bay of the northern sea.', description_de: 'Fahr auf der Whalebone Bay, der Bucht am Nordmeer.', icon: '🌊' },
  { id: 'bay-lead', name: 'Over the lead', name_de: 'Über die Rinne', description: 'Jump across an open lead in Whalebone Bay.', description_de: 'Spring über eine offene Rinne in der Whalebone Bay.', icon: '🦭' },
  { id: 'tarn-pages', name: 'Airmail', name_de: 'Luftpost', description: 'Find all six pages of the pilot’s notebook on High Tarn.', description_de: 'Finde alle sechs Seiten des Flugbuchs auf High Tarn.', icon: '📓' },
  { id: 'tarn-free', name: 'Cleared for take-off', name_de: 'Startfreigabe', description: 'Free the Wren, the mail plane in the ice of High Tarn.', description_de: 'Befreie die Wren, das Postflugzeug im Eis von High Tarn.', icon: '✈️' },
  { id: 'bay-free', name: 'Back to the sea', name_de: 'Zurück ins Meer', description: 'Free the Old Grey, the whale under the ice of Whalebone Bay.', description_de: 'Befreie die Old Grey, den Wal unter dem Eis der Whalebone Bay.', icon: '🐋' },
];

export type AchievementId = (typeof ACHIEVEMENTS)[number]['id'];

/** Extra high-score lists on Toki (the main list is the coins earned). */
export const BOARD_TIME = 'thaw-time';
export const BOARD_COMBO = 'best-combo';
export const BOARD_TIME_TARN = 'thaw-time-tarn';
export const BOARD_TIME_BAY = 'thaw-time-bay';
export const BOARD_CATALOGUE = 'catalogue';
