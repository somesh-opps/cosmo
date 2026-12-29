import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import {attachFrame} from './panda.js';

const SIZE = 96;
const FRAME_DURATION = 110;
const WALK_STEP_MS = 33;
const CHASE_STEP_MS = 17;

// Each stride is one full cycle in unscaled pixels. The mouth position
// follows the head in each drawing, before scaling or mirroring.
const CAT = {
    stride: 54,
    mouth: [[86, 55], [86, 54.25], [86, 53.75], [86, 54.5],
        [86, 55], [86, 54.25], [86, 53.75], [86, 54.5]],
};
const PANDA = {
    stride: 52,
    mouth: [[77, 51.7], [77.5, 52.3], [77.8, 54.5], [77.5, 54.4],
        [77, 52.4], [76.5, 52.1], [76.3, 53.5], [76.5, 53.2]],
};

export class WalkingAnimation {
    constructor(images) {
        this.actor = new St.Widget({
            layout_manager: new Clutter.FixedLayout(),
            width: SIZE, height: SIZE, reactive: false,
        });
        this.actor.set_pivot_point(0.5, 0.5);
        this._timerId = 0;
        try {
            this.setFrames(images);
        } catch (error) {
            this.actor.destroy();
            throw error;
        }
    }

    setFrames(images) {
        const frames = images.walk.map(file => new Gio.FileIcon({file}));
        if (!this._sprite) {
            this._sprite = new St.Icon({
                gicon: frames[0], icon_size: SIZE,
                width: SIZE, height: SIZE, reactive: false,
            });
            attachFrame(this.actor, this._sprite);
        } else {
            this._sprite.set_gicon(frames[0]);
        }
        this.frames = frames;
        this._gait = images.cat ? CAT : images.panda ? PANDA : null;
        this.currentFrame = 0;
    }

    _stepAt(distance) {
        const count = this.frames.length;
        this._showFrame(Math.round(distance * count / this._gait.stride) % count);
    }

    carryStep(distance, grip, facing, scale = 1) {
        if (!this._gait) {
            this._showFrame(Math.floor(distance * this.frames.length / 80) % this.frames.length);
            return;
        }
        this._stepAt(distance / scale);
        const [x, y] = this._gait.mouth[this.currentFrame];
        grip.set_position((facing < 0 ? SIZE - x : x) - 9, y - 9);
    }

    setMirrored(mirrored) {
        this.actor.scale_x = mirrored ? -1 : 1;
    }

    _showFrame(index) {
        if (index === this.currentFrame)
            return;
        this.currentFrame = index;
        this._sprite.set_gicon(this.frames[index]);
    }

    start({durationMs, localDistance, chasing, walkRate = 1, onProgress, onComplete}) {
        this.stop();
        const stepMs = chasing ? CHASE_STEP_MS : WALK_STEP_MS;
        const frameMs = FRAME_DURATION / (chasing ? 2 : walkRate);
        const startUs = GLib.get_monotonic_time();
        const step = elapsed => {
            if (this._gait)
                this._stepAt(localDistance * elapsed / durationMs);
            else
                this._showFrame(Math.floor(elapsed / frameMs) % this.frames.length);
        };
        step(0);

        // One clock drives the feet and position. Skip stale frames after delays.
        this._timerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, stepMs, () => {
            const elapsedMs = (GLib.get_monotonic_time() - startUs) / 1000;
            if (elapsedMs >= durationMs) {
                // Changing state can stop this walk or start a new one.
                this._timerId = 0;
                onComplete();
                return GLib.SOURCE_REMOVE;
            }

            step(elapsedMs);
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
        this._gait = this._sprite = null;
        this.frames = [];
    }
}
