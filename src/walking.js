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
// Scale the panda about its ground line, including the grip during fetch.
const PANDA_SCALE = 1.4;
const PAW_LINE = 94;
const PANDA = {
    stride: 58,
    mouth: [
        [86.1, 63.7], [86.1, 64.3], [86.2, 64.8], [86.3, 65.2],
        [86.4, 65.5], [86.4, 65.5], [86.5, 65.4], [86.5, 65],
        [86.5, 64.6], [86.5, 64], [86.4, 63.5], [86.4, 63.1],
        [86.3, 62.9], [86.2, 62.8], [86.1, 63], [86.1, 63.3],
        [86.1, 63.7], [86.1, 64.2], [86.2, 64.6], [86.3, 64.9],
        [86.4, 65.1], [86.4, 65.1], [86.5, 64.9], [86.5, 64.5],
        [86.5, 64], [86.5, 63.5], [86.4, 63.1], [86.4, 62.7],
        [86.3, 62.5], [86.2, 62.6], [86.1, 62.8], [86.1, 63.2],
    ],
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
        // Keep the panda's poses ready so a fast chase never queues an
        // asynchronous icon replacement on every tick.
        const poses = [];
        try {
            const count = images.panda ? frames.length : 1;
            for (let i = 0; i < count; i++) {
                const icon = new St.Icon({
                    gicon: frames[i], icon_size: SIZE, opacity: i === 0 ? 255 : 0,
                    width: SIZE, height: SIZE, reactive: false,
                });
                attachFrame(this.actor, icon);
                poses.push(icon);
                if (images.panda) {
                    icon.set_pivot_point(0.5, PAW_LINE / SIZE);
                    icon.set_scale(PANDA_SCALE, PANDA_SCALE);
                }
            }
        } catch (error) {
            for (const icon of poses)
                icon.destroy();
            throw error;
        }
        for (const icon of this._poses ?? [])
            icon.destroy();
        this._poses = poses;
        this._sprite = poses[0];
        this.frames = frames;
        this._gait = images.cat ? CAT : images.panda ? PANDA : null;
        this.currentFrame = 0;
    }

    _stepAt(distance) {
        const count = this.frames.length;
        this._showFrame(Math.round(distance * count / this._gait.stride) % count);
    }

    stepAtDistance(distance) {
        if (this._gait)
            this._stepAt(distance);
        else
            this._showFrame(Math.floor(distance * this.frames.length / 80) % this.frames.length);
    }

    carryStep(distance, grip, facing, scale = 1) {
        this.stepAtDistance(this._gait ? distance / scale : distance);
        if (!this._gait)
            return;
        let [x, y] = this._gait.mouth[this.currentFrame];
        if (this._gait === PANDA) {
            x = SIZE / 2 + (x - SIZE / 2) * PANDA_SCALE;
            y = PAW_LINE + (y - PAW_LINE) * PANDA_SCALE;
        }
        grip.set_position((facing < 0 ? SIZE - x : x) - 9, y - 9);
    }

    setMirrored(mirrored) {
        this.actor.scale_x = mirrored ? -1 : 1;
    }

    _showFrame(index) {
        if (index === this.currentFrame)
            return;
        this.currentFrame = index;
        if (this._gait === PANDA) {
            this._sprite.opacity = 0;
            this._sprite = this._poses[index];
            this._sprite.opacity = 255;
        } else {
            this._sprite.set_gicon(this.frames[index]);
        }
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
        this._poses = [];
    }
}
