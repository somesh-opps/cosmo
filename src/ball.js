import Gio from 'gi://Gio';
import Clutter from 'gi://Clutter';
import St from 'gi://St';

const BALL_SIZE = 24;
const MIN_TRAVEL_DISTANCE = 200;
const MIN_PEAK_HEIGHT = 80;
const MAX_PEAK_HEIGHT = 150;
const HORIZONTAL_SPEED = 300;
const BOUNCE_RESTITUTION = 0.48;
const ROLL_DURATION = 650;

export class Ball {
    constructor(extensionDir, layoutManager, onLanded) {
        if (typeof onLanded !== 'function')
            throw new TypeError('onLanded must be a function');

        const file = extensionDir.resolve_relative_path('assets/common/ball.png');
        if (!file.query_exists(null))
            throw new Error('Missing ball image: ' + file.get_path());

        this._layoutManager = layoutManager;
        this._onLanded = onLanded;
        this._timeline = null;
        this._frameId = 0;
        this._completedId = 0;
        this._active = false;
        this._attached = false;
        this._destroyed = false;
        this.actor = new St.Icon({
            gicon: new Gio.FileIcon({file}),
            icon_size: BALL_SIZE,
            reactive: false,
        });
        this.setSize(BALL_SIZE);
        this.actor.set_pivot_point(0.5, 0.5);
        this.actor.hide();
    }

    setSize(size) {
        this.size = size;
        this.actor.icon_size = size;
        this.actor.set_size(size, size);
    }

    get active() {
        return this._active;
    }

    isTooClose(startX, targetX) {
        return Math.abs(targetX - startX) < MIN_TRAVEL_DISTANCE;
    }

    throwBall(startX, groundY, targetX, monitor) {
        if (this._destroyed || this._active ||
            !St.Settings.get().enable_animations || !monitor ||
            !Number.isFinite(targetX))
            return false;

        const minX = monitor.x;
        const maxX = monitor.x + monitor.width - this.size;
        const x = Math.max(minX, Math.min(maxX, startX));
        const target = Math.max(minX, Math.min(maxX, targetX));
        if (this.isTooClose(x, target))
            return false;

        const distance = Math.abs(target - x);
        const sign = target < x ? -1 : 1;
        const y = Math.max(
            monitor.y,
            Math.min(
                monitor.y + monitor.height - this.size,
                groundY
            )
        );
        const maxPeak = Math.min(MAX_PEAK_HEIGHT, y - monitor.y);
        if (maxPeak < MIN_PEAK_HEIGHT)
            return false;

        const peakHeight = Math.min(
            maxPeak,
            Math.max(MIN_PEAK_HEIGHT, distance * 0.3)
        );
        const flightDuration = distance / HORIZONTAL_SPEED;
        const gravity = 8 * peakHeight / (flightDuration * flightDuration);
        const initialVelocity = 4 * peakHeight / flightDuration;
        const bounceCount = 2 + Math.floor(Math.random() * 2);
        const bounces = [];
        let elapsed = flightDuration;
        let bounceVelocity = initialVelocity * BOUNCE_RESTITUTION;

        for (let index = 0; index < bounceCount; index++) {
            const duration = 2 * bounceVelocity / gravity;
            bounces.push({
                startTime: elapsed,
                duration,
                velocity: bounceVelocity,
            });
            elapsed += duration;
            bounceVelocity *= BOUNCE_RESTITUTION;
        }

        const totalDuration = elapsed + ROLL_DURATION / 1000;
        const totalMilliseconds = Math.ceil(totalDuration * 1000);
        this._startX = x;
        this._groundY = y;
        this._direction = sign;
        this._monitor = monitor;
        this._travel = {
            distance,
            duration: totalDuration,
        };
        this._flight = {
            duration: flightDuration,
            gravity,
            velocity: initialVelocity,
        };
        this._bounces = bounces;
        this.actor.set_position(x, y);
        this._layoutManager.addChrome(this.actor, {
            affectsStruts: false,
            trackFullscreen: true,
        });
        this._attached = true;
        this.actor.rotation_angle_z = 0;
        this.actor.show();
        this._active = true;

        this._timeline = new Clutter.Timeline({
            actor: this.actor,
            duration: totalMilliseconds,
            repeat_count: 0,
        });
        this._frameId = this._timeline.connect('new-frame', timeline => {
            this._update(timeline.get_elapsed_time() / 1000);
        });
        this._completedId = this._timeline.connect('completed', () => {
            this._update(totalDuration);
            this._disconnectTimeline();
            this._onLanded(this);
        });
        this._timeline.start();
        return true;
    }

    _update(elapsed) {
        let height;
        const {distance, duration: totalDuration} = this._travel;
        const progress = Math.max(0, Math.min(1, elapsed / totalDuration));
        const travelled = distance * progress * (2 - progress);
        let x = this._startX + this._direction * travelled;
        const {duration, gravity, velocity} = this._flight;

        if (elapsed < duration) {
            height = velocity * elapsed -
                0.5 * gravity * elapsed * elapsed;
        } else {
            const bounce = this._bounces.find(item =>
                elapsed < item.startTime + item.duration
            );

            if (bounce) {
                const bounceTime = elapsed - bounce.startTime;
                height = bounce.velocity * bounceTime -
                    0.5 * gravity * bounceTime * bounceTime;
            } else {
                height = 0;
            }
        }

        x = Math.max(
            this._monitor.x,
            Math.min(this._monitor.x + this._monitor.width - this.size, x)
        );
        const y = Math.max(this._monitor.y, this._groundY - height);
        this.actor.set_position(x, y);
        this.actor.rotation_angle_z =
            (x - this._startX) / (this.size / 2) * 180 / Math.PI;
    }

    stop() {
        this._disconnectTimeline();
        this._active = false;
        if (this.actor) {
            this.actor.hide();
            this.actor.rotation_angle_z = 0;
            if (this._attached) {
                this._layoutManager.removeChrome(this.actor);
                this._attached = false;
            }
        }

        this._bounces = [];
        this._travel = null;
        this._flight = null;
        this._monitor = null;
    }

    destroy() {
        if (this._destroyed)
            return;

        this.stop();
        this.actor.destroy();
        this.actor = null;
        this._layoutManager = null;
        this._onLanded = null;
        this._destroyed = true;
    }

    _disconnectTimeline() {
        if (!this._timeline)
            return;

        if (this._frameId)
            this._timeline.disconnect(this._frameId);
        if (this._completedId)
            this._timeline.disconnect(this._completedId);

        this._timeline.stop();
        this._timeline = null;
        this._frameId = 0;
        this._completedId = 0;
    }
}
