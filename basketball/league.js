export const POSITIONS = ['PG', 'SG', 'SF', 'PF', 'C'];
export const ROSTER_LIMIT = 15;
export const REGULAR_WEEKS = 14;

const conferences = [
  ['MIAA', 'II', 0, 'Northwest Missouri State;Washburn;Fort Hays State;Central Missouri;Pittsburg State;Missouri Western'],
  ['GLIAC', 'II', 0, 'Grand Valley State;Ferris State;Northern Michigan;Michigan Tech;Lake Superior State;Saginaw Valley State'],
  ['RMAC', 'II', 0, 'Colorado Mesa;Colorado School of Mines;Fort Lewis;MSU Denver;Black Hills State;CSU Pueblo'],
  ['PSAC', 'II', 0, 'Indiana (PA);West Chester;Gannon;East Stroudsburg;Slippery Rock;California (PA)'],
  ['America East', 'I', 1, 'Vermont;UMass Lowell;Maine;Bryant;Binghamton;UMBC;NJIT;New Hampshire'],
  ['Ohio Valley', 'I', 1, 'Morehead State;SIUE;Tennessee State;Southeast Missouri State;UT Martin;Lindenwood;Western Illinois;Eastern Illinois'],
  ['Missouri Valley', 'I', 2, 'Bradley;Drake;Northern Iowa;Belmont;Illinois State;Indiana State;Murray State;Southern Illinois'],
  ['Atlantic 10', 'I', 2, 'VCU;Dayton;Saint Louis;Richmond;Loyola Chicago;George Mason;St. Bonaventure;Saint Joseph’s'],
  ['ACC', 'I', 3, 'Duke;North Carolina;Louisville;Clemson;Virginia;Wake Forest;NC State;Syracuse'],
  ['Big Ten', 'I', 3, 'Michigan State;Michigan;Purdue;Illinois;Indiana;Wisconsin;Iowa;Ohio State'],
  ['Big 12', 'I', 3, 'Kansas;Houston;Arizona;Baylor;Iowa State;Texas Tech;Cincinnati;West Virginia'],
  ['SEC', 'I', 3, 'Kentucky;Florida;Tennessee;Auburn;Alabama;Arkansas;South Carolina;Vanderbilt']
];

const elite = new Set(['Duke', 'North Carolina', 'Michigan State', 'Purdue', 'Kansas', 'Houston', 'Arizona', 'Kentucky', 'Florida']);
const colors = ['#d06b51', '#74acdf', '#dea94e', '#8ab995', '#ad9add', '#df8fb0', '#77c8c9', '#cb8668'];
export const SCHOOLS = conferences.flatMap(([conference, division, tier, names]) =>
  names.split(';').map((name, index) => ({
    id: name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/-$/, ''),
    name, conference, division, tier: elite.has(name) ? 4 : tier, color: colors[index]
  }))
);

export const TIERS = ['Division II', 'Low-major D-I', 'Mid-major D-I', 'High-major D-I', 'Premier D-I'];
export const GAME_PLANS = {
  pace: ['Slow', 'Balanced', 'Fast'],
  offense: ['Attack the paint', 'Balanced', 'Shoot threes'],
  defense: ['Protect the rim', 'Balanced', 'Pressure the ball']
};
export const FIRST_NAMES = 'Isaiah Jaylen Marcus Elijah Noah Cam Malik Jalen Adrian Devin Bryce Tyler Zion Micah Josiah Chris Mason Cole Andre Tre Caleb Dylan Isaac KJ Nico Brandon Jeremiah Trent Asher Jonah Darius CJ Bennett'.split(' ');
export const LAST_NAMES = 'Anderson Banks Bell Brown Carter Clark Coleman Cooper Davis Ellis Foster Green Hall Harris Hayes Hill Jackson James Johnson Jones King Lee Lewis Martin Miller Mitchell Moore Morris Reed Scott Taylor Thomas Walker Ward White Williams Wright Young'.split(' ');
