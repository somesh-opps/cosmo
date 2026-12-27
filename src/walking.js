import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

const SIZE = 96;
const FRAME_DURATION = 110;
const WALK_STEP_MS = 33;
const CHASE_STEP_MS = 17;

export class WalkingAnimation {
    constructor(extensionDir) {
        this.frames = [];

        for (let frame = 1; frame <= 8; frame++) {
            const file = extensionDir.resolve_relative_path(
                `assets/walking/walk-0${frame}.png`
            );
            if (!file.query_exists(null))
                throw new Error('Missing walking frame: ' + file.get_path());

            this.frames.push(new Gio.FileIcon({file}));
        }

        this.currentFrame = 0;
        this.actor = new St.Icon({
            gicon: this.frames[this.currentFrame],
            icon_size: SIZE,
            reactive: false,
        });
        this.actor.set_size(SIZE, SIZE);
        this.actor.set_pivot_point(0.5, 0.5);

        this._timerId = 0;
    }

    setMirrored(mirrored) {
        this.actor.scale_x = mirrored ? -1 : 1;
    }

    _showFrame(index) {
        if (index === this.currentFrame)
            return;
        this.currentFrame = index;
        this.actor.set_gicon(this.frames[index]);
    }

    start({durationMs, chasing, walkRate = 1, onProgress, onComplete}) {
        this.stop();
        const stepMs = chasing ? CHASE_STEP_MS : WALK_STEP_MS;
        // Match footfalls to distance while keeping the original chase cadence.
        const frameMs = FRAME_DURATION / (chasing ? 2 : walkRate);
        const startUs = GLib.get_monotonic_time();
        this._showFrame(0);

        // One clock drives the feet and position. Skip stale frames after delays.
        this._timerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, stepMs, () => {
            const elapsedMs = (GLib.get_monotonic_time() - startUs) / 1000;
            if (elapsedMs >= durationMs) {
                // Changing state can stop this walk or start a new one.
                this._timerId = 0;
                onComplete();
                return GLib.SOURCE_REMOVE;
            }

            this._showFrame(Math.floor(elapsedMs / frameMs) % this.frames.length);
            onProgress(elapsedMs / durationMs);
            return GLib.SOURCE_CONTINUE;
        });
    }

    stop() {
        if (this._timerId)
            GLib.source_remove(this._timerId);
        this._timerId = 0;
    }

    destroy() {
        this.stop();
        this.actor.destroy();
        this.actor = null;
        this.frames = [];
    }
}
