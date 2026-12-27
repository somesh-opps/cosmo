import Clutter from 'gi://Clutter';
import St from 'gi://St';
import {restoreBallTransforms} from './pickup.js';

const SPEED = 135; // logical pixels per second
const STRIDE = 80; // distance covered by one eight-frame cycle
const SIZE = 96;
const GRIP_HALF = 9;

export class CarryingAnimation {
    constructor(container, pet, walking, ballActor, onComplete) {
        this._container = container;
        this._pet = pet;
        this._walking = walking;
        this._ballActor = ballActor;
        this._onComplete = onComplete;
        this._timeline = null;
        this._saved = null;
        this._facing = 1;
        this._previousMirror = false;
    }

    get active() {
        return this._timeline !== null;
    }

    start(direction, saved, originX) {
        if (this.active || !this._container || !saved?.grip ||
            !Number.isFinite(originX) || !St.Settings.get().enable_animations) {
            saved?.grip?.hide();
            restoreBallTransforms(this._ballActor, saved);
            return false;
        }

        const from = this._container.get_x();
        const delta = originX - from;
        const distance = Math.abs(delta);
        const facing = Math.sign(delta) || direction;
        this._saved = saved;
        this._facing = facing;
        this._previousMirror = this._walking.actor.scale_x < 0;
        this._pet.hide();
        this._walking.stop();
        this._walking.setMirrored(facing < 0);
        this._walking.actor.show();
        this._ballActor.opacity = 0;
        saved.grip.scale_x = facing;
        saved.grip.set_position((facing < 0 ? SIZE - 86 : 86) - GRIP_HALF, 44);
        saved.grip.show();

        // Position and gait share a single clock. The grip inherits the
        // container's motion, including on the first and last frames.
        const draw = p => {
            const travelled = distance * p;
            this._container.set_x(from + delta * p);
            const frames = this._walking.frames;
            const index = Math.floor(travelled * frames.length / STRIDE) % frames.length;
            if (this._walking.currentFrame !== index) {
                this._walking.actor.set_gicon(frames[index]);
                this._walking.currentFrame = index;
            }
        };
        draw(0);
        if (distance < 1) {
            draw(1);
            this._finish(true);
            return true;
        }
        const t = new Clutter.Timeline({
            actor: this._container,
            duration: Math.max(1, Math.round(1000 * distance / SPEED)),
            repeat_count: 0,
        });
        this._timeline = t;
        this._frame = t.connect('new-frame', () => draw(t.get_progress()));
        this._done = t.connect('completed', () => {
            draw(1);
            this._finish(true);
        });
        t.start();
        return true;
    }

    _finish(notify) {
        if (!this._saved)
            return false;

        const t = this._timeline;
        this._timeline = null;
        if (t) {
            t.disconnect(this._frame);
            t.disconnect(this._done);
            t.stop();
        }

        const saved = this._saved;
        this._saved = null;
        this._walking.actor.hide();
        this._walking.setMirrored(this._previousMirror);

        if (notify) {
            const handoff = {
                direction: this._facing,
                grip: saved.grip,
                saved,
                originX: this._container.get_x(),
                originY: this._container.get_y(),
                groundY: this._container.get_y() + SIZE * this._container.scale_y,
                gripCenterX: saved.grip.get_x() + GRIP_HALF,
                gripCenterY: saved.grip.get_y() + GRIP_HALF,
            };

            if (this._onComplete?.(handoff))
                return true;
        }

        saved.grip.hide();
        if (this._ballActor) {
            this._ballActor.hide();
            restoreBallTransforms(this._ballActor, saved);
        }
        return true;
    }

    stop() {
        return this._finish(false);
    }

    destroy() {
        this.stop();
        this._onComplete = null;
        this._container = null;
        this._walking = null;
        this._ballActor = null;
        this._pet = null;
    }
}
