import {ACTIVITIES} from './activities.js';

// Pairs are one-based pose numbers and hold times in milliseconds.
// Reach is measured from the centre of the pet in units of pet width.
// Sniffs reuse the fetch poses. Only the eating poses include the food.
const BISCUIT = {
    reach: 0.34,
    sniff: [[1, 145], [2, 135], [3, 190], [2, 115], [3, 190]],
    eat: [
        [1, 230], [2, 165], [3, 270],
        [4, 210], [5, 190], [4, 185], [5, 210],
        [6, 185], [7, 170], [6, 170], [7, 220],
        [8, 340], [9, 210], [10, 245], [11, 290], [12, 355],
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
