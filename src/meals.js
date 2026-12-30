import {ACTIVITIES} from './activities.js';

// Pairs are one-based pose numbers and hold times in milliseconds.
// Reach is measured from the centre of the pet in units of pet width.
// Sniffs reuse the fetch poses. Only the eating poses include the food.
const BISCUIT = {
    reach: 0.34,
    sniff: [[1, 85], [2, 80], [3, 115], [2, 75], [3, 110]],
    // Optional third value marks the downstroke (+1) or release (-1) of a chew.
    eat: [
        [1, 120], [2, 95], [3, 100],
        [4, 135, 1], [5, 120, -1], [4, 140, 1], [5, 125, -1],
        [6, 135, 1], [7, 120, -1], [6, 135, 1], [7, 120, -1],
        [8, 190], [9, 110], [10, 120], [11, 155], [12, 195],
    ],
    front: 10,
};

const BAMBOO = {
    reach: 0.41,
    sniff: [
        [1, 115], [3, 100], [4, 105], [5, 105], [6, 190], [5, 100], [4, 100],
    ],
    sit: 320,
    finish: ACTIVITIES[1],
};

const FISH = {
    reach: 0.335,
    sniff: [[1, 140], [2, 145], [3, 215], [2, 115], [3, 155]],
    eat: [
        [1, 240], [2, 195], [3, 205], [2, 180], [3, 185],
        [4, 220], [5, 195], [6, 210], [7, 230],
        [8, 285], [9, 205], [10, 230],
    ],
    front: 10,
    // Finish with one paw wash from the grooming artwork.
    finish: [
        [3, 180], [5, 145], [4, 155], [6, 170], [7, 150], [8, 170],
        [9, 200], [8, 165], [10, 185], [11, 175], [12, 230],
    ],
};

export const MEALS = [BISCUIT, BAMBOO, FISH];
