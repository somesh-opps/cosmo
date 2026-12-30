// These keys follow pet-type order. Keep the preference indices stable.
export const PERSONALITY_KEYS = ['dog-personality', 'panda-personality', 'cat-personality'];

// Multipliers apply to the user's base choices. Smaller waits mean more
// frequent events. No profile enables a disabled effect or changes fetch.
const BALANCED = {
    speed: 1,
    walkWait: 1,
    napLength: 1,
    activityWait: 1,
    wagWait: 1,
    gesture: 1,
    reaction: 1,
};

const PROFILES = [
    BALANCED,
    {...BALANCED, activityWait: 0.65, wagWait: 0.6, reaction: 1.25}, // Playful
    {...BALANCED, speed: 0.75, napLength: 1.5, activityWait: 1.5}, // Lazy
    {...BALANCED, walkWait: 1.75, speed: 0.85, gesture: 0.55, reaction: 0.4}, // Shy
    {...BALANCED, speed: 1.25, napLength: 0.65, activityWait: 0.6}, // Energetic
];

export function personalityFor(settings, petType) {
    return PROFILES[settings.get_uint(PERSONALITY_KEYS[petType])] ?? BALANCED;
}
