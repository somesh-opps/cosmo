// A failed add can leave a child outside the parent's destruction tree.
export function attachFrame(parent, child) {
    try {
        parent.add_child(child);
    } catch (error) {
        if (!child.get_parent())
            child.destroy();
        throw error;
    }
}

// Positions are relative to the 96 px unscaled pet.
export const PANDA_PICKUP_SCALE = 1.28;

export function pandaGrip(index) {
    const bend = index / 8;
    const [x, y] = [72 - 1.5 * bend, 65.55 + 21.45 * bend];
    // Use the same pivot as the artwork so the ball stays on the ground.
    return [48 + (x - 48) * PANDA_PICKUP_SCALE, 87 + (y - 87) * PANDA_PICKUP_SCALE];
}

// Centres of the ball in the three full-body cat poses, in 96 px space.
const CAT_GRIPS = [[86, 54], [85, 68], [86, 87]];

export function catGrip(index) {
    return CAT_GRIPS[index];
}
