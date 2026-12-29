import Gio from 'gi://Gio';
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import {PetSheet, attachFrame, pandaGrip, catGrip} from './panda.js';

export const PICKUP_SIZE = 96;
export const PICKUP_GROUND_X = 82;

// The second half reuses the same four images in reverse order.
// Each row gives the time, pose and (after contact) the grip centre.
const POSES = [
    [0, 1],
    [80, 2],
    [145, 3],
    [210, 4, 82, 89],
    [315, 3, 86, 83],
    [385, 2, 86, 67],
    [460, 1, 86, 50],
];
const DURATION = 570;

export function restoreBallTransforms(actor, saved) {
    if (!actor || !saved)
        return;
    saved.grip?.hide();
    actor.set_pivot_point(...saved.ballPivot);
    actor.set_position(saved.ballX, saved.ballY);
    actor.set_scale(saved.ballScaleX, saved.ballScaleY);
    actor.rotation_angle_z = saved.ballRotation;
    actor.opacity = saved.ballOpacity;
}

export class PickupAnimation {
    constructor(images, container, pet, walkingActor, ballActor, onComplete) {
        this._pet = pet;
        this._walking = walkingActor;
        this._ball = ballActor;
        this._onComplete = onComplete;
        this._timeline = null;
        this._saved = null;
        this.actor = new St.Widget({
            layout_manager: new Clutter.FixedLayout(),
            width: PICKUP_SIZE, height: PICKUP_SIZE, reactive: false,
        });
        this.actor.set_pivot_point(0.5, 0.5);
        try {
            this.setPoses(images);
            this._grip = this._load(images.bite, 18);
            this.actor.hide();
            this._grip.hide();
            container.add_child(this.actor);
            container.add_child(this._grip);
        } catch (error) {
            this.actor.destroy();
            this._grip?.destroy();
            throw error;
        }
    }

    _load(file, size) {
        const icon = new St.Icon({
            gicon: new Gio.FileIcon({file}),
            icon_size: size, width: size, height: size, reactive: false,
        });
        icon.set_pivot_point(0.5, 0.5);
        return icon;
    }

    setPoses(images) {
        for (const child of this.actor.get_children())
            child.destroy();
        this._sheet = null;
        this._poses = [];
        this.contactPose = images.cat ? 2 : 8;
        this.dropPose = images.cat ? 1 : 4;
        this.gripAt = images.cat ? catGrip : images.panda ? pandaGrip : null;
        if (images.panda) {
            this._sheet = new PetSheet(images.pickup, 3);
            attachFrame(this.actor, this._sheet.actor);
        } else {
            for (const file of images.pickup) {
                const icon = this._load(file, PICKUP_SIZE);
                attachFrame(this.actor, icon);
                this._poses.push(icon);
            }
        }
    }

    get hasGripPoses() {
        return Boolean(this.gripAt);
    }

    showPose(index) {
        if (this._sheet)
            this._sheet.show(index);
        else
            this._poses.forEach((icon, i) => { icon.visible = i === index; });
    }

    get active() {
        return this._timeline !== null;
    }

    start(direction) {
        if (this.active || !this._ball?.visible || !St.Settings.get().enable_animations)
            return false;
        const ball = this._ball;
        this._saved = {
            ballX: ball.get_x(), ballY: ball.get_y(),
            ballScaleX: ball.scale_x, ballScaleY: ball.scale_y,
            ballPivot: ball.get_pivot_point(), ballRotation: ball.rotation_angle_z,
            ballOpacity: ball.opacity, grip: this._grip,
            petVisible: this._pet.visible, walkingVisible: this._walking.visible,
        };
        this._pet.hide();
        this._walking.hide();
        this.actor.scale_x = direction;
        this._grip.scale_x = direction;
        this._last = -1;
        this._draw(0);
        this.actor.show();
        const t = new Clutter.Timeline({actor: this.actor, duration: DURATION, repeat_count: 0});
        this._timeline = t;
        this._frame = t.connect('new-frame', () => this._draw(t.get_elapsed_time()));
        this._done = t.connect('completed', () => {
            this._draw(DURATION);
            this._finish(true);
        });
        t.start();
        return true;
    }

    _draw(ms) {
        let index, x, y;
        if (this.hasGripPoses) {
            // Keep the mouth at ground level long enough to transfer the ball.
            const bend = Math.max(0, Math.min(1, ms / 210, (535 - ms) / 245));
            index = Math.round(this.contactPose * (1 - Math.cos(Math.PI * bend)) / 2);
            if (ms >= 210)
                [x, y] = this.gripAt(index);
        } else {
            let n = POSES.length - 1;
            while (n > 0 && ms < POSES[n][0])
                n--;
            [, index, x, y] = POSES[n];
            index--;
        }
        const key = index * 2 + Number(x !== undefined);
        if (key !== this._last) {
            this._last = key;
            this.showPose(index);
            if (x !== undefined) {
                this._ball.opacity = 0;
                this._grip.set_position((this.actor.scale_x < 0 ? PICKUP_SIZE - x : x) - 9, y - 9);
                this._grip.show();
            }
        }
        if (x === undefined) {
            const p = Math.min(1, ms / 210);
            const size = this._ball.get_width() || 24;
            // Match the 18 px grip inside the scaled puppy.
            const shrink = size * (1 - 18 / 24) * p * p * (3 - 2 * p);
            this._ball.set_pivot_point(0.5, 0.5);
            this._ball.set_scale(1 - shrink / size, 1 - shrink / size);
            this._ball.set_y(this._saved.ballY + shrink / 2);
        }
    }

    _finish(notify) {
        const t = this._timeline;
        if (!t)
            return false;
        this._timeline = null;
        t.disconnect(this._frame);
        t.disconnect(this._done);
        t.stop();
        this.actor.hide();
        const saved = this._saved;
        this._saved = null;
        if (notify && this._onComplete(saved))
            return true;
        restoreBallTransforms(this._ball, saved);
        this._pet.visible = saved.petVisible;
        this._walking.visible = saved.walkingVisible;
        return true;
    }

    stop() {
        return this._finish(false);
    }

    destroy() {
        this.stop();
        this.actor?.destroy();
        this._sheet = null;
        this._grip?.destroy();
        this._poses = [];
        this.actor = this._grip = this._pet = this._walking = this._ball = null;
        this._onComplete = null;
    }
}
