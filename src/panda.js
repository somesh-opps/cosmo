import Gio from 'gi://Gio';
import Clutter from 'gi://Clutter';
import St from 'gi://St';

const SIZE = 96;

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

// A fixed viewport keeps neighbouring cells out of the scaled and mirrored pet.
// Only the texture offset changes during playback. No icon loads per footstep.
export class PetSheet {
    constructor(file, columns = 4) {
        this.columns = columns;
        this.actor = new St.Widget({
            layout_manager: new Clutter.FixedLayout(),
            width: SIZE, height: SIZE, clip_to_allocation: true, reactive: false,
        });
        const pixels = columns * SIZE;
        try {
            this.icon = new St.Icon({
                gicon: new Gio.FileIcon({file}),
                icon_size: pixels, width: pixels, height: pixels, reactive: false,
            });
            attachFrame(this.actor, this.icon);
        } catch (error) {
            this.actor.destroy();
            throw error;
        }
        this.actor.hide();
        this.frame = -1;
    }

    show(index) {
        if (index !== this.frame) {
            this.icon.translation_x = -(index % this.columns) * SIZE;
            this.icon.translation_y = -Math.floor(index / this.columns) * SIZE;
            this.frame = index;
        }
        if (!this.actor.visible)
            this.actor.show();
    }
}

// Projected mouth coordinates in the original 96 px space, before mirroring.
export function pandaGrip(index) {
    const bend = index / 8;
    return [72 - 1.5 * bend, 65.55 + 21.45 * bend];
}

export function carryGrip(index) {
    const phase = index * Math.PI / 8;
    return [72, 65.55 + 1.2 * Math.sin(2 * phase - 0.55) + 0.45 * Math.sin(phase)];
}

// Centres of the ball in the three full-body cat poses, in 96 px space.
const CAT_GRIPS = [[86, 54], [85, 68], [86, 87]];

export function catGrip(index) {
    return CAT_GRIPS[index];
}
