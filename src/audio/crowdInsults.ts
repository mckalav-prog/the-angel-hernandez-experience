export interface CrowdHeckle {
  section: string;
  quote: string;
  voiceLine: string;
}

export const DOUBLE_MISS_INSULTS: readonly CrowdHeckle[] = [
  {
    section: 'SECTION 104',
    quote: '"GET SOME GLASSES, BLUE! MY DOG HAS A BETTER STRIKE ZONE THAN YOU!"',
    voiceLine: 'Get some glasses, Blue! My dog has a better strike zone than you!'
  },
  {
    section: 'FRONT ROW',
    quote: '"TWO IN A ROW?! CHECK THIS GUY\'S FANDUEL ACCOUNT RIGHT NOW!"',
    voiceLine: 'Two in a row?! Check this guy\'s betting account right now!'
  },
  {
    section: 'SECTION 106',
    quote: '"EVEN ANGEL HERNANDEZ IS LAUGHING AT THAT CALL FROM HIS COUCH!"',
    voiceLine: 'Even Angel Hernandez is laughing at that call from his couch!'
  },
  {
    section: 'BEHIND THE NET',
    quote: '"ARE YOU GUESSING BACK THERE?! FLIP A COIN NEXT TIME, BLUE!"',
    voiceLine: 'Are you guessing back there? Flip a coin next time, Blue!'
  },
  {
    section: 'BLEACHER CREATURES',
    quote: '"HEY UMP, YOUR GUIDE DOG IS BARKING AT YOU FROM THE DUGOUT!"',
    voiceLine: 'Hey ump! Your guide dog is barking at you from the dugout!'
  },
  {
    section: 'SECTION 102',
    quote: '"BRING IN THE ROBO-UMPS ALREADY! YOU\'RE ROBBING THE BALLGAME!"',
    voiceLine: 'Bring in the robo umps already! You are robbing the ballgame!'
  },
  {
    section: 'BOX SEATS',
    quote: '"THAT BALL WAS IN ANOTHER ZIP CODE AND YOU STILL MISSED IT!"',
    voiceLine: 'That ball was in another zip code and you still missed it!'
  },
  {
    section: 'SECTION 105',
    quote: '"TAKE OFF THE MASK, BLUE — YOU\'RE CALLING IT WITH YOUR EYES CLOSED!"',
    voiceLine: 'Take off the mask, Blue! You are calling it with your eyes closed!'
  }
];

export const SINGLE_MISS_JEERS: readonly string[] = [
  '"COME ON, BLUE!"',
  '"OPEN YOUR EYES!"',
  '"OH, THAT\'S TERRIBLE!"',
  '"YOU MISSED THAT ONE, UMP!"',
  '"WHERE WAS THAT?!"',
  '"BOOOOO! TERRIBLE CALL!"'
];

export const GREAT_CALL_CHEERS: readonly string[] = [
  '"PAINTED THE CORNER! GREAT CALL, BLUE!"',
  '"EAGLE EYES BACK THERE!"',
  '"NAILED THAT BORDERLINE PITCH!"',
  '"BIG LEAGUE UMPIRE RIGHT THERE!"',
  '"LOCKED IN! DON\'T MISS A THING!"'
];

export function pickRandom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function pickDistinctHeckles(count: number): CrowdHeckle[] {
  const pool = [...DOUBLE_MISS_INSULTS];
  const picked: CrowdHeckle[] = [];
  for (let i = 0; i < count && pool.length > 0; i++) {
    const idx = Math.floor(Math.random() * pool.length);
    picked.push(pool.splice(idx, 1)[0]);
  }
  return picked;
}
