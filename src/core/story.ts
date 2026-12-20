// The words of the game: the intro, the six pages of each lake's story and its ending.
import type { LakeId } from './lakes';

export const INTRO: string[] = [
  'Every winter the lake freezes. This winter it never stopped.',
  'Out in the middle, deep under the ice, there is a ship. Nobody remembers how it got there.',
  'You have a pair of skates, a broom and an ice pick.',
  'It is a start.',
];

export interface LogPage { title: string; text: string }
export const LOG_PAGES: LogPage[] = [
  { title: 'Log of the Marigold · first page', text: 'Cast off from the southern harbours with a full hold. They say the valley beyond the mountains has never seen an orchard. We mean to change that.' },
  { title: 'Log of the Marigold · second page', text: 'Up the long river. Forty crates below deck: apple, cherry, plum, pear. Every one sealed in wax and packed in straw. The crew call her the garden ship.' },
  { title: 'Log of the Marigold · third page', text: 'The river opens into a lake as wide as a sea. The far shore is in sight. The air smells of snow, and it is only September.' },
  { title: 'Log of the Marigold · fourth page', text: 'Ice on the rigging this morning. The lake is closing around us faster than we can row. We burn the spare oars to keep the seed crates from freezing.' },
  { title: 'Log of the Marigold · fifth page', text: 'She is held fast. We walk to shore tomorrow, over the ice. The crates stay: they are too heavy, and the cold will keep them. Somebody will come back for them in spring.' },
  { title: 'Log of the Marigold · last page', text: 'If you are reading this, you are the somebody. The spring is in the hold. It has been waiting a very long time. Please let it out.' },
];

export const ENDING: string[] = [
  'The Marigold was never wrecked.',
  'She was a delivery: forty crates of seed for a valley that had no orchards. The winter caught her one day from shore.',
  'Her crew walked home and meant to come back in spring. But the spring was in her hold, and so it never came.',
  'Until somebody skated out with a broom and an ice pick.',
  'It is spring on the lake now. It took a while.',
];

// ---------- High Tarn: the pilot's notebook and its ending ----------
export const TARN_PAGES: LogPage[] = [
  { title: 'Pilot’s notebook · first page', text: 'The last mail run over the pass before winter. Forty sacks of letters for the valley. The Wren flies like a bird with a cold: she complains, but she flies.' },
  { title: 'Pilot’s notebook · second page', text: 'Snow over the pass. I follow a river of cloud and hope there is a valley under it. The compass spins. The altimeter does not lie.' },
  { title: 'Pilot’s notebook · third page', text: 'The engine coughs. Below me, a round blue eye in the mountains: a lake, frozen solid. The Wren has floats, not skis. It will have to do.' },
  { title: 'Pilot’s notebook · fourth page', text: 'Down. Gently, nearly. One float cracked, but the ice held. The quiet up here is enormous. I have a stove, a rope and forty sacks of other people’s news.' },
  { title: 'Pilot’s notebook · fifth page', text: 'Third day. The ice is creeping up her floats. I walk down the valley along the stream tomorrow. The mail stays dry in her hold. The cold keeps everything.' },
  { title: 'Pilot’s notebook · last page', text: 'If you found her: these letters were always meant to arrive. Let her bring them home.' },
];
export const TARN_ENDING: string[] = [
  'The Wren was never lost.',
  'She came down on the tarn with forty sacks of letters, and the mountain kept her like a secret.',
  'Her pilot walked down the valley and told everyone where she was. Nobody could get through that ice.',
  'Until somebody skated up the pass with a broom and a hot-water drill.',
  'The tarn is blue water again. The letters are dry. The post is very, very late.',
];

// ---------- Whalebone Bay: the harbour master's book and its ending ----------
export const BAY_PAGES: LogPage[] = [
  { title: 'Harbour master’s book · first page', text: 'The whalers have gone south for good. The station is quiet: three sheds, a slipway and too many bones. I stay on to keep the light.' },
  { title: 'Harbour master’s book · second page', text: 'An old grey whale comes into the bay every autumn, the one the whalers never caught. She circles the wrecks and leaves before the ice.' },
  { title: 'Harbour master’s book · third page', text: 'This year she stayed too long. The ice came in one night from the open sea, faster than I have ever seen it come.' },
  { title: 'Harbour master’s book · fourth page', text: 'She is held in the middle of the bay. At night I hear her breathe through the ice. I keep a hole open for her with an axe. It closes every morning.' },
  { title: 'Harbour master’s book · fifth page', text: 'The cold is stronger than I am. I leave for the south on the last sledge. I leave her this book, and my apologies.' },
  { title: 'Harbour master’s book · last page', text: 'If you are reading this, cut her loose. She has waited for the sea longer than anyone should.' },
];
export const BAY_ENDING: string[] = [
  'The Old Grey was never a ghost.',
  'She was the whale the whalers never caught, caught at last by the ice instead.',
  'Long nights went over her one after another, and she slept under the bay through all of them.',
  'Until somebody skated out with a broom, a drill and a great deal of patience.',
  'Spring has come to the bay. She breathes, and turns for the open sea.',
];

/** The six pages and the ending of each lake. */
export const STORY: Record<LakeId, { pages: LogPage[]; ending: string[] }> = {
  home: { pages: LOG_PAGES, ending: ENDING },
  tarn: { pages: TARN_PAGES, ending: TARN_ENDING },
  bay: { pages: BAY_PAGES, ending: BAY_ENDING },
};

export const TIPS: string[] = [
  'Skate over snow to sweep it away. Dark shapes in the ice are worth cutting out.',
  'Hold the tool button over a shape to cut it free. It lands on your sled.',
  'Haul your sled to the cabin on the south shore to sell.',
  'Deeper ice hides better finds. Better tools reach deeper.',
  'Drift, jump and spin: tricks pay coins, and flow makes you faster.',
];
