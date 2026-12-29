import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import {PandaSheet, attachFrame, carryGrip} from './panda.js';

const SIZE = 96;
const FRAME_DURATION = 110;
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
        this._dog = null;
        this._sheets = null;
        this._sheet = null;
        this.currentFrame = -1;
        if (images.panda) {
            this._sheets = {};
            for (const name of ['walk', 'trot', 'carry']) {
                const sheet = new PandaSheet(images[name]);
                attachFrame(this.actor, sheet.actor);
                this._sheets[name] = sheet;
            }
        } else {
            this.frames = images.walk.map(file => new Gio.FileIcon({file}));
            this._dog = new St.Icon({
                gicon: this.frames[0], icon_size: SIZE,
                width: SIZE, height: SIZE, reactive: false,
            });
            attachFrame(this.actor, this._dog);
            this.currentFrame = 0;
        }
    }

    _pandaStep(name, index) {
        const sheet = this._sheets[name];
        if (sheet !== this._sheet) {
            this._sheet?.actor.hide();
            this._sheet = sheet;
        }
        this.currentFrame = index % 16;
        sheet.show(this.currentFrame);
    }

    carryStep(distance, grip, facing, scale = 1) {
        if (!this._sheets) {
            this._showFrame(Math.floor(distance * this.frames.length / 80) % this.frames.length);
            return;
        }
        this._pandaStep('carry', Math.floor(distance * 16 / (52 * scale)));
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
        this._dog.set_gicon(this.frames[index]);
    }

    start({durationMs, localDistance, chasing, walkRate = 1, onProgress, onComplete}) {
        this.stop();
        const stepMs = chasing ? CHASE_STEP_MS : WALK_STEP_MS;
        // The panda plants each paw for part of a 40 or 56 px stride.
        const stride = chasing ? 56 : 40;
        const frameMs = FRAME_DURATION / (chasing ? 2 : walkRate);
        const startUs = GLib.get_monotonic_time();
        const step = elapsed => {
            if (this._sheets)
                this._pandaStep(chasing ? 'trot' : 'walk',
                    Math.floor(localDistance * elapsed * 16 / (durationMs * stride)));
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
        this._sheet = this._sheets = this._dog = null;
        this.frames = [];
    }
}
