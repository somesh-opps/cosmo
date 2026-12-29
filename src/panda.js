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
export function pandaGrip(index) {
    const bend = index / 8;
    return [72 - 1.5 * bend, 65.55 + 21.45 * bend];
}

// Centres of the ball in the three full-body cat poses, in 96 px space.
const CAT_GRIPS = [[86, 54], [85, 68], [86, 87]];

export function catGrip(index) {
    return CAT_GRIPS[index];
}
