// The words of the game: the intro, the six log pages and the ending.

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

export const TIPS: string[] = [
  'Skate over snow to sweep it away. Dark shapes in the ice are worth cutting out.',
  'Hold the tool button over a shape to cut it free. It lands on your sled.',
  'Haul your sled to the cabin on the south shore to sell.',
  'Deeper ice hides better finds. Better tools reach deeper.',
  'Drift, jump and spin: tricks pay coins, and flow makes you faster.',
];
