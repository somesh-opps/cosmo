import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import {PetSheet, attachFrame, carryGrip} from './panda.js';

const SIZE = 96;
const FRAME_DURATION = 110;
const CAT_STRIDE = 56;
const CAT_MOUTH_Y = [73, 73, 73, 73, 72.5, 73, 73, 74];
const WALK_STEP_MS = 33;
const CHASE_STEP_MS = 17;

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
        for (const child of this.actor.get_children())
            child.destroy();
        this.frames = [];
        this._sprite = null;
        this._sheets = null;
        this._sheet = null;
        this.currentFrame = -1;
        this._cat = images.cat;
        if (images.panda) {
            this._sheets = {};
            for (const name of ['walk', 'trot', 'carry']) {
                const sheet = new PetSheet(images[name]);
                attachFrame(this.actor, sheet.actor);
                this._sheets[name] = sheet;
            }
        } else {
            this.frames = images.walk.map(file => new Gio.FileIcon({file}));
            this._sprite = new St.Icon({
                gicon: this.frames[0], icon_size: SIZE,
                width: SIZE, height: SIZE, reactive: false,
            });
            attachFrame(this.actor, this._sprite);
            this.currentFrame = 0;
        }
    }

    _sheetStep(name, index) {
        const sheet = this._sheets[name];
        if (sheet !== this._sheet) {
            this._sheet?.actor.hide();
            this._sheet = sheet;
        }
        this.currentFrame = index % (sheet.columns ** 2);
        sheet.show(this.currentFrame);
    }

    carryStep(distance, grip, facing, scale = 1) {
        if (this._cat) {
            // The eight full drawings share a fixed mouth and baseline.
            const frame = Math.floor(distance * this.frames.length / (CAT_STRIDE * scale));
            this._showFrame(frame % this.frames.length);
            const x = facing < 0 ? SIZE - 88 : 88;
            grip.set_position(x - 9, CAT_MOUTH_Y[this.currentFrame] - 9);
            return;
        }
        if (!this._sheets) {
            this._showFrame(Math.floor(distance * this.frames.length / 80) % this.frames.length);
            return;
        }
        const stride = 52;
        this._sheetStep('carry', Math.floor(distance * 16 / (stride * scale)));
        const [x, y] = carryGrip(this.currentFrame);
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
        // Each stride is measured in local pixels, before pet scaling.
        const stride = chasing ? 56 : 40;
        const frames = 16;
        const frameMs = FRAME_DURATION / (chasing ? 2 : walkRate);
        const startUs = GLib.get_monotonic_time();
        const step = elapsed => {
            if (this._cat) {
                const distance = localDistance * elapsed / durationMs;
                this._showFrame(Math.round(distance * 8 / CAT_STRIDE) % 8);
            } else if (this._sheets)
                this._sheetStep(chasing ? 'trot' : 'walk',
                    Math.floor(localDistance * elapsed * frames / (durationMs * stride)));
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
        this._sheet = this._sheets = this._sprite = null;
        this.frames = [];
    }
}
