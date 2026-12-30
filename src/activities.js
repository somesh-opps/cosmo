import GLib from 'gi://GLib';

// Each pair is a one-based PNG number and its hold time in milliseconds.
// Repeat the contact poses without loading duplicate textures.
const SCRATCH = [
    [1, 170], [2, 175], [3, 185], [4, 135],
    [5, 130], [6, 125], [5, 120], [6, 110],
    [7, 135], [8, 130], [7, 115], [8, 115], [7, 135], [8, 155],
    [9, 175], [3, 145], [2, 180],
    [10, 110], [11, 115], [10, 105], [11, 105], [12, 255],
];
const BAMBOO = [
    [1, 350], [2, 430], [3, 340], [4, 330], [5, 450], [6, 350],
    [7, 345], [8, 440], [9, 320], [10, 405], [11, 240], [12, 360],
];
const GROOM = [
    [1, 160], [2, 280], [3, 210],
    [6, 130], [5, 125], [4, 170], [6, 150], [5, 125], [4, 170], [6, 175],
    [7, 155], [8, 150], [9, 200], [8, 160], [10, 190],
    [8, 170], [9, 195], [8, 165], [10, 220],
    [11, 210], [2, 160], [12, 230],
];

export const ACTIVITIES = [SCRATCH, BAMBOO, GROOM];
const INTERVALS = [[180, 300], [60, 180], [20, 45]];

export class ActivityTimer {
    constructor() {
        this._id = 0;
        this._remaining = null;
    }

    resume(frequency, waitScale, play) {
        if (this._id)
            return;

        const [min, max] = INTERVALS[frequency] ?? INTERVALS[1];
        const baseDelay = this._remaining ??
            (min * 1000 + Math.floor(Math.random() * ((max - min) * 1000 + 1)));
        this._waitScale = waitScale;
        const delay = Math.max(1, Math.round(baseDelay * waitScale));
        this._deadline = GLib.get_monotonic_time() + delay * 1000;
        this._id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, delay, () => {
            this._id = 0;
            this._remaining = null;
            play();
            return GLib.SOURCE_REMOVE;
        });
    }

    // Sitting periods are usually much shorter than the activity interval.
    // Carry the unused time across walks, naps, trips home and play.
    pause() {
        if (!this._id)
            return;

        GLib.source_remove(this._id);
        this._id = 0;
        const left = this._deadline - GLib.get_monotonic_time();
        // Store unscaled time so switching pets preserves progress.
        this._remaining = Math.max(0, left / 1000 / this._waitScale);
    }

    reset() {
        this.pause();
        this._remaining = null;
    }
}
