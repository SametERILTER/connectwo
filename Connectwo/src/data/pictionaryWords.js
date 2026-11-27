export const WORDS = {
  Animals: {
    Easy: ['CAT', 'DOG', 'FISH', 'BIRD', 'COW', 'PIG', 'DUCK', 'FROG', 'HORSE', 'SHEEP'],
    Medium: ['PENGUIN', 'GIRAFFE', 'ELEPHANT', 'BUTTERFLY', 'TURTLE', 'DOLPHIN', 'MONKEY', 'KANGAROO', 'OCTOPUS', 'OWL'],
    Hard: ['CHAMELEON', 'PORCUPINE', 'FLAMINGO', 'HEDGEHOG', 'JELLYFISH', 'PLATYPUS', 'SEA HORSE', 'PEACOCK', 'SCORPION', 'WALRUS'],
  },
  Food: {
    Easy: ['APPLE', 'BANANA', 'PIZZA', 'CAKE', 'EGG', 'BREAD', 'CHEESE', 'COOKIE', 'GRAPES', 'MILK'],
    Medium: ['HAMBURGER', 'ICE CREAM', 'SPAGHETTI', 'PANCAKE', 'WATERMELON', 'POPCORN', 'SANDWICH', 'DONUT', 'PINEAPPLE', 'CARROT'],
    Hard: ['SUSHI', 'TACO', 'BROCCOLI', 'PRETZEL', 'AVOCADO', 'LASAGNA', 'CUPCAKE', 'COCONUT', 'HOT DOG', 'FRENCH FRIES'],
  },
  Objects: {
    Easy: ['CUP', 'BOOK', 'CHAIR', 'HAT', 'KEY', 'BALL', 'CLOCK', 'SHOE', 'DOOR', 'LAMP'],
    Medium: ['UMBRELLA', 'GLASSES', 'BICYCLE', 'AIRPLANE', 'TELEPHONE', 'SCISSORS', 'GUITAR', 'BACKPACK', 'CAMERA', 'ROBOT'],
    Hard: ['TELESCOPE', 'HOURGLASS', 'LIGHTHOUSE', 'COMPASS', 'TYPEWRITER', 'PARACHUTE', 'SKATEBOARD', 'VACUUM CLEANER', 'WHEELBARROW', 'DRAWBRIDGE'],
  },
  Nature: {
    Easy: ['SUN', 'MOON', 'STAR', 'TREE', 'FLOWER', 'CLOUD', 'RAIN', 'MOUNTAIN', 'LEAF', 'SNOW'],
    Medium: ['RAINBOW', 'VOLCANO', 'WATERFALL', 'ISLAND', 'DESERT', 'TULIP', 'LIGHTNING', 'CACTUS', 'BEACH', 'FOREST'],
    Hard: ['TORNADO', 'GLACIER', 'AURORA', 'CANYON', 'SOLAR ECLIPSE', 'COASTLINE', 'QUICKSAND', 'GEYSER', 'SUNFLOWER', 'MILKY WAY'],
  },
};

const DIFFICULTIES = ['Easy', 'Medium', 'Hard'];

/**
 * Picks a random word. category/difficulty may be 'Mixed' (union of cells).
 * Avoids words in usedWords (Set or array); if the pool is exhausted the
 * repetition list is cleared (when it is a Set) and the pick is repeated.
 */
export function pickWord(category, difficulty, usedWords) {
  const categories = category && WORDS[category] ? [category] : Object.keys(WORDS);
  const difficulties = DIFFICULTIES.includes(difficulty) ? [difficulty] : DIFFICULTIES;

  const pool = [];
  categories.forEach((c) => difficulties.forEach((d) => pool.push(...WORDS[c][d])));

  const used = usedWords instanceof Set ? usedWords : new Set(usedWords || []);
  let available = pool.filter((w) => !used.has(w));
  if (available.length === 0) {
    if (usedWords instanceof Set) usedWords.clear();
    available = pool;
  }
  return available[Math.floor(Math.random() * available.length)];
}
