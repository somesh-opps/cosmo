import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {attachFrame} from './panda.js';

const SIZE = 96;
const THRESHOLD = 6;
const TIMEOUT_MS = 30000;

// The dog artwork has different margins in lift, tuck and land. Match
// the seated ear span (70% of the canvas) and align the face and paws.
const STYLES = [
    {
        scale: 1.255, tuckScale: 1.222, landScale: 1.10,
        offsetX: [-6.5, -5.5, -1.5], landY: 1.5,
        pawPadding: [0.019, 0.060], floorPadding: 0.003,
        sway: 8, settle: 165, squash: 0,
    },
    {scale: 1.21, sway: 5, settle: 270, squash: 0.135},
    {scale: 1.30, sway: 10, settle: 165, squash: 0.07},
];

const clamp = (x, min, max) => Math.max(min, Math.min(x, max));

export class PetDrag {
    constructor(container, images, onLift, onEnd) {
        this._actor = container;
        this._onLift = onLift;
        this._onEnd = onEnd;
        this._icons = [];
        this._press = null;
        this._grab = null;
        this._clock = null;
        this._timeout = 0;
        this.setPet(images);
        this._mappedId = container.connect('notify::mapped', () => {
            if (!container.mapped)
                this.cancel();
        });
        this._eventId = container.connect('event', (_actor, event) => {
            if (!this._grab)
                return Clutter.EVENT_PROPAGATE;
            try {
                return this._event(event);
            } catch (error) {
                this.cancel();
                console.error('Cosmo drag cancelled', error);
                return Clutter.EVENT_STOP;
            }
        });
    }

    setPet(images) {
        const icons = [];
        try {
            for (const file of images.drag) {
                const icon = new St.Icon({
                    gicon: new Gio.FileIcon({file}),
                    icon_size: SIZE, width: SIZE, height: SIZE,
                    reactive: false, opacity: 0,
                });
                attachFrame(this._actor, icon);
                icons.push(icon);
                icon.set_pivot_point(0.5, icons.length === 3 ? 1 : 0.32);
            }
        } catch (error) {
            for (const icon of icons)
                icon.destroy();
            throw error;
        }
        for (const icon of this._icons)
            icon.destroy();
        this._icons = icons;
        this._style = STYLES[images.petType];
        const {offsetX, landY} = this._style;
        if (offsetX) {
            icons.forEach((icon, i) => icon.set_position(offsetX[i], i === 2 ? landY : 0));
        }
    }

    get active() {
        return this._press !== null;
    }

    begin(event, monitor, size, bottom, animate) {
        if (!monitor || this.active)
            return false;
        const [x, y] = event.get_coords();
        if (!Number.isFinite(x) || !Number.isFinite(y))
            return false;
        const grab = global.stage.grab(this._actor);
        if (!grab)
            return false;
        if (grab.is_revoked?.()) {
            grab.dismiss();
            return false;
        }
        this._grab = grab;
        this._press = {
            x, y, size, animate, lifted: false,
            origin: this._actor.get_x(),
            floor: monitor.y + monitor.height - size - bottom,
            left: monitor.x, right: monitor.x + monitor.width - size,
            top: monitor.y + Math.ceil(size * 0.13),
        };
        try {
            this._timeout = GLib.timeout_add(GLib.PRIORITY_DEFAULT, TIMEOUT_MS, () => {
                this._timeout = 0;
                this.cancel();
                return GLib.SOURCE_REMOVE;
            });
            if (typeof grab.is_revoked === 'function') {
                this._revokedId = grab.connect('notify::revoked', () => {
                    if (grab.is_revoked())
                        this.cancel();
                });
            }
        } catch (error) {
            this.cancel(false);
            throw error;
        }
        return true;
    }

    _event(event) {
        switch (event.type()) {
        case Clutter.EventType.MOTION:
            this._move(...event.get_coords());
            break;
        case Clutter.EventType.BUTTON_RELEASE:
            if (event.get_button() === Clutter.BUTTON_PRIMARY) {
                this._move(...event.get_coords());
                this._ungrab();
                if (this._press.lifted)
                    this._drop();
                else
                    this._finish('click');
            }
            break;
        case Clutter.EventType.BUTTON_PRESS:
            if (event.get_button() === Clutter.BUTTON_SECONDARY)
                this.cancel();
            break;
        case Clutter.EventType.KEY_PRESS:
            if (event.get_key_symbol() === Clutter.KEY_Escape)
                this.cancel();
            break;
        default:
            return Clutter.EVENT_PROPAGATE;
        }
        return Clutter.EVENT_STOP;
    }

    _pose(index) {
        this._icons.forEach((icon, i) => {
            icon.opacity = i === index ? 255 : 0;
        });
    }

    _move(x, y) {
        const p = this._press;
        if (!Number.isFinite(x) || !Number.isFinite(y))
            return;
        const dx = x - p.x;
        const dy = y - p.y;
        if (!p.lifted) {
            if (Math.hypot(dx, dy) < THRESHOLD)
                return;
            p.lifted = true;
            this._onLift();
            const {scale, tuckScale = scale} = this._style;
            this._icons[0].set_scale(scale, scale);
            this._icons[1].set_scale(tuckScale, tuckScale);
            this._pose(0);
            p.lastX = p.x;
            p.lastTime = GLib.get_monotonic_time();
            p.lean = 0;
            if (p.animate) {
                this._play(1800, progress => {
                    const age = (GLib.get_monotonic_time() - p.lastTime) / 1000;
                    this._icons[0].rotation_angle_z = p.lean * Math.exp(-age / 155) +
                        1.8 * Math.sin(2 * Math.PI * progress);
                });
            }
        }
        const now = GLib.get_monotonic_time();
        const vx = (x - p.lastX) / Math.max(8, (now - p.lastTime) / 1000);
        p.lean = p.lean * 0.6 + clamp(vx, -1, 1) * this._style.sway * 0.4;
        p.lastTime = now;
        p.lastX = x;
        // The airborne portrait is longer than the seated pet. Stop at
        // paw contact rather than shrinking it as it approaches the ground.
        const limit = p.floor - this._clearance(0);
        const newY = clamp(p.floor + dy, Math.min(p.top, limit), limit);
        this._actor.set_position(clamp(p.origin + dx, p.left, p.right), newY);
    }

    _clearance(index) {
        const {size} = this._press;
        const {pawPadding, floorPadding = 0.02} = this._style;
        const padding = pawPadding?.[index] ?? (index === 0 ? 0.018 : 0.066);
        const scale = this._icons[index].scale_y;
        return size * ((0.68 - padding) * scale - 0.68 + floorPadding);
    }

    _drop() {
        this._stopClock();
        const p = this._press;
        const start = this._actor.get_y();
        const x = this._actor.get_x();
        const tuck = p.floor - start > p.size * 0.35;
        const height = Math.max(0, p.floor - this._clearance(tuck ? 1 : 0) - start);
        if (!p.animate) {
            this._actor.set_position(x, p.floor);
            this._finish('drop');
            return;
        }

        const fall = Math.min(780, Math.sqrt(2 * height / 0.005));
        const duration = Math.ceil(fall + this._style.settle);
        const angle = this._icons[0].rotation_angle_z;
        this._icons[tuck ? 1 : 0].rotation_angle_z = angle;
        this._pose(tuck ? 1 : 0);
        this._play(duration, progress => {
            const elapsed = progress * duration;
            if (elapsed < fall) {
                const t = elapsed / fall;
                const y = start + height * t * t;
                this._actor.set_position(x, y);
                this._icons[tuck ? 1 : 0].rotation_angle_z = angle * (1 - t);
            } else {
                this._actor.set_position(x, p.floor);
                this._pose(2);
                const t = Math.min(1, (elapsed - fall) / this._style.settle);
                const impact = this._style.squash * Math.min(1, 0.28 + height / (2 * p.size));
                const bend = impact * Math.sin(t * Math.PI * 2) * (1 - t) ** 2 * 1.65;
                const {landScale = 1} = this._style;
                this._icons[2].set_scale(landScale * (1 + bend * 0.48), landScale * (1 - bend));
            }
        }, () => {
            this._actor.set_position(x, p.floor);
            this._finish('drop');
        });
    }

    _play(duration, draw, done = null) {
        const clock = new Clutter.Timeline({
            actor: this._actor, duration, repeat_count: done ? 0 : -1,
        });
        this._clock = clock;
        this._frame = clock.connect('new-frame', () => draw(clock.get_progress()));
        if (done)
            this._done = clock.connect('completed', done);
        clock.start();
    }

    _stopClock() {
        if (!this._clock)
            return;
        if (this._frame)
            this._clock.disconnect(this._frame);
        if (this._done)
            this._clock.disconnect(this._done);
        this._frame = this._done = 0;
        this._clock.stop();
        this._clock = null;
    }

    _ungrab() {
        if (this._timeout)
            GLib.source_remove(this._timeout);
        this._timeout = 0;
        const grab = this._grab;
        this._grab = null;
        if (this._revokedId)
            grab.disconnect(this._revokedId);
        this._revokedId = 0;
        grab?.dismiss();
    }

    _finish(outcome, notify = true) {
        this._ungrab();
        this._stopClock();
        this._press = null;
        for (const icon of this._icons) {
            icon.opacity = 0;
            icon.rotation_angle_z = 0;
            icon.set_scale(1, 1);
        }
        if (notify)
            this._onEnd(outcome);
    }

    cancel(notify = true) {
        if (!this.active)
            return;
        if (this._press.lifted)
            this._actor.set_position(this._press.origin, this._press.floor);
        this._finish('cancel', notify);
    }

    destroy() {
        this.cancel(false);
        this._actor.disconnect(this._eventId);
        this._actor.disconnect(this._mappedId);
        for (const icon of this._icons)
            icon.destroy();
        this._icons = [];
        this._actor = this._onLift = this._onEnd = null;
    }
}
