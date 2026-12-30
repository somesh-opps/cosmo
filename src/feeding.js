import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {TargetPicker} from './aiming.js';
import {MEALS} from './meals.js';

const APPROACH_SPEED = 105;
const FOOD_RATIO = 0.36;
const clamp = (x, min, max) => Math.max(min, Math.min(x, max));

export class FoodDelivery {
    constructor(owner, file) {
        this._owner = owner;
        this._picker = new TargetPicker(file, Main.layoutManager, () => false,
            (x, y) => {
                this._drop(x, y);
                return true;
            },
            placed => {
                if (!placed)
                    owner.cancelFeeding();
            });
    }

    start(monitor) {
        const o = this._owner;
        const [x, y] = global.get_pointer();
        this._size = Math.round(o._puppySize * FOOD_RATIO);
        this._picker.setSize(this._size);
        this._picker.setIcon(o.foodIcon);
        return this._picker.start(monitor, x, y);
    }

    get _reduced() {
        return St.ReducedMotion &&
            this._owner.settings.reduced_motion === St.ReducedMotion.REDUCE;
    }

    _drop(x, y) {
        const o = this._owner;
        const size = this._size;
        const floor = o.container.get_y() + o._puppySize;
        // Place the visible bottom of each food on the same line as the paws.
        const bottom = o._isCat ? 0.8 : o._isPanda ? 0.97 : 0.87;
        const ground = Math.round(floor - size * bottom);
        this._food = new St.Icon({
            gicon: o.foodIcon, icon_size: size, width: size, height: size,
            reactive: false,
        });
        this._direction = x + size / 2 < o.container.get_x() + o._puppySize / 2 ? -1 : 1;
        this._food.set_pivot_point(0.5, 0.5);
        this._food.set_scale(this._direction, 1);
        this._food.set_position(x, y);
        Main.layoutManager.addChrome(this._food, {affectsStruts: false, trackFullscreen: true});
        this._attached = true;

        const land = () => {
            this._food.set_position(x, ground);
            this._approach(x + size / 2);
        };
        if (this._reduced || Math.abs(ground - y) < 2) {
            land();
            return;
        }

        const duration = Math.round(clamp(16 * Math.sqrt(Math.abs(ground - y)), 180, 650));
        this._animate(duration, t => {
            const fall = ground >= y ? t * t : t * (2 - t);
            this._food.set_y(y + (ground - y) * fall);
        }, land);
    }

    _approach(center) {
        const o = this._owner;
        const monitor = Main.layoutManager.primaryMonitor;
        if (!monitor) {
            o.cancelFeeding();
            return;
        }

        const width = o._puppySize;
        const start = o.container.get_x();
        const delta = center - (start + width / 2);
        const direction = this._direction;
        const reach = width * MEALS[o._petType].reach;
        const target = clamp(center - width / 2 - direction * reach,
            monitor.x, monitor.x + monitor.width - width);
        if (Math.abs(delta) <= reach || Math.abs(target - start) < 1) {
            this._arrive();
            return;
        }

        if (this._reduced) {
            o.container.set_x(target);
            this._arrive();
            return;
        }

        o.pet.hide();
        o.walking.actor.show();
        o.walking.setMirrored(direction < 0);
        o._startWalkingMovement({x: target, y: o.container.get_y()},
            APPROACH_SPEED * o._personality.speed, () => this._arrive());
    }

    _arrive() {
        const o = this._owner;
        if (this._reduced) {
            o._resetPose();
            this._animate(960, () => {}, () => this._finishMeal());
            return;
        }

        const meal = MEALS[o._petType];
        const {steps, contact, duration} = this._schedule(meal);
        o.walking.actor.hide();
        o.pet.hide();
        const start = this._food.get_x();
        const width = o._puppySize;
        const middle = o.container.get_x() + (width - this._size) / 2;
        const grip = middle + this._direction * width * meal.reach;
        const ground = this._food.get_y();
        let index = -1;
        const draw = t => {
            if (this._reduced) {
                o.cancelFeeding();
                return;
            }
            const elapsed = t * duration;
            if (elapsed < contact) {
                const pull = meal.sit ? Math.max(0, 1 - (contact - elapsed) / meal.sit) : 0;
                const bend = Math.min(1, elapsed / 300);
                const x = start + (grip - start) * bend + (middle - grip) * pull;
                this._alignFood(x, ground, bend, pull);
            }
            if (index < 0 || elapsed >= steps[index].until) {
                // Skip overdue poses after a delayed redraw.
                while (index < steps.length - 1 && (index < 0 || elapsed >= steps[index].until))
                    index++;
                this._clearPose();
                this._food.opacity = elapsed < contact ? 255 : 0;
                const {actor, facing, pickup, chew} = steps[index];
                this._pose = actor;
                if (pickup !== null) {
                    o.pickup.showPose(pickup);
                    actor.show();
                } else {
                    actor.set_pivot_point(0.5, chew ? 1 : 0.5);
                    actor.opacity = 255;
                }
                actor.set_scale(facing, 1);
            }

            // Keep the paws planted and move continuously across each pair
            // of seated bite poses, even if the redraw missed the handoff.
            const {actor, chew, until, ms} = steps[index];
            if (chew) {
                const phase = 1 - (until - elapsed) / ms;
                actor.scale_y = 1 - 0.012 * (1 - chew * Math.cos(Math.PI * phase));
            }
        };

        draw(0);
        this._animate(duration, draw, () => {
            if (!this._reduced)
                o._spawnClickHearts();
            this._finishMeal();
        });
    }

    _finishMeal() {
        // A pending species change is applied on the way back to idle.
        this._owner.hunger.completeMeal();
        this._owner.cancelFeeding();
    }

    _schedule(meal) {
        const o = this._owner;
        const frames = o._sequenceFrames;
        const steps = [];
        let duration = 0;
        const add = (actor, ms, facing, pickup = null, chew = 0) => {
            duration += ms;
            steps.push({actor, until: duration, ms, facing, pickup, chew});
        };

        for (const [n, ms] of meal.sniff)
            add(o.pickup.actor, ms, this._direction, n - 1);
        // This pose sits back on the haunches facing left in the source art.
        if (meal.sit)
            add(frames['wake-stretching'][2], meal.sit, -this._direction);
        const contact = duration;
        for (const [n, ms, chew] of meal.eat ?? [])
            add(frames.eating[n - 1], ms, n < meal.front ? this._direction : 1, null, chew);
        for (const [n, ms] of meal.finish ?? [])
            add(frames['random-activities'][n - 1], ms, o._isPanda ? this._direction : 1);

        return {steps, contact, duration};
    }

    // Match the position and size of the snack painted into the first
    // bite. The panda draws the bamboo across its lap as it sits.
    _alignFood(x, ground, bend, pull) {
        const o = this._owner;
        const shrink = (o._isPanda ? 0.38 : 0.2) * bend;
        const scale = 1 - shrink + 0.6 * pull * pull;
        const drop = shrink * (o._isPanda ? 0.47 : 0.3);
        this._food.set_position(x, ground + this._size * (drop - 0.28 * pull));
        this._food.set_scale(scale * this._direction, scale);
        const tilt = o._isPanda ? -120 * pull : o._isCat ? 0 : 16 * bend;
        this._food.rotation_angle_z = this._direction * tilt;
    }

    _clearPose() {
        if (!this._pose)
            return;
        if (this._pose === this._owner.pickup.actor)
            this._pose.hide();
        else
            this._pose.opacity = 0;
        this._pose.set_scale(1, 1);
        this._pose.set_pivot_point(0.5, 0.5);
        this._pose = null;
    }

    _animate(duration, draw, done) {
        const clock = new Clutter.Timeline({actor: this._owner.container, duration});
        this._clock = clock;
        this._frameId = clock.connect('new-frame', () => draw(clock.get_progress()));
        this._doneId = clock.connect('completed', () => {
            this._stopClock();
            done();
        });
        clock.start();
    }

    _stopClock() {
        if (!this._clock)
            return;
        this._clock.disconnect(this._frameId);
        this._clock.disconnect(this._doneId);
        this._clock.stop();
        this._clock = null;
    }

    stop() {
        this._picker.cancel(false);
        this._stopClock();
        this._clearPose();
        if (this._attached)
            Main.layoutManager.removeChrome(this._food);
        this._attached = false;
        this._food?.destroy();
        this._food = null;
    }

    destroy() {
        this.stop();
        this._picker.destroy();
        this._owner = null;
    }
}
