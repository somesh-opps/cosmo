import Clutter from 'gi://Clutter';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {TargetPicker} from './aiming.js';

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
        const direction = delta < 0 ? -1 : 1;
        const reach = width * 0.55;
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
        o._resetPose();
        // Hold the food beside the pet, then clear the desktop.
        this._animate(960, t => {
            if (!this._reduced)
                this._food.opacity = Math.round(255 * Math.min(1, (1 - t) * 3));
        }, () => {
            if (!this._reduced)
                o._spawnClickHearts();
            o.cancelFeeding();
        });
    }

    _animate(duration, draw, done) {
        const clock = new Clutter.Timeline({actor: this._food, duration});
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
