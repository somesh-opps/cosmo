import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';

const HEART_COUNT = 3;
const HEART_STAGGER = 100;
const BURST_COOLDOWN = 500;
const MIN_SIZE = 16;
const MAX_SIZE = 24;
const MIN_FLOAT_DISTANCE = 40;
const MAX_FLOAT_DISTANCE = 65;
const MIN_DURATION = 1000;
const MAX_DURATION = 1500;
const MAX_DRIFT = 16;
const PANDA_COLORS = ['#0089EE', '#52C7FF', '#FFFFFF'];
const COLORS = ['#FF4D6D', '#FF758F', '#FFB3C6'];

export class HeartEffects {
    constructor(layoutManager) {
        this._layoutManager = layoutManager;
        this._enabled = true;
        this._colors = COLORS;
        this._hearts = new Set();
        this._cooldownTimerId = 0;
        this._onCooldown = false;
        this._destroyed = false;
    }

    setPanda(panda) {
        const colors = panda ? PANDA_COLORS : COLORS;
        if (colors === this._colors)
            return;
        this.stop();
        this._colors = colors;
    }

    setEnabled(enabled) {
        this._enabled = enabled;
        if (!enabled)
            this.stop();
    }

    spawn(containerX, containerY, direction, scale = 1) {
        if (!this._enabled || this._destroyed || this._onCooldown ||
            !St.Settings.get().enable_animations)
            return;

        this._onCooldown = true;
        this._cooldownTimerId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            BURST_COOLDOWN,
            () => {
                this._cooldownTimerId = 0;
                this._onCooldown = false;
                return GLib.SOURCE_REMOVE;
            }
        );

        for (let index = 0; index < HEART_COUNT; index++) {
            const size = MIN_SIZE + Math.floor(
                Math.random() * (MAX_SIZE - MIN_SIZE + 1)
            );
            const actor = new St.Label({
                text: '♥',
                style: [
                    `font-size: ${Math.round(size * scale)}px; color: ${this._colors[index]};`,
                    'text-shadow: 0 1px 2px rgba(0, 0, 0, 0.4);',
                ].join(' '),
                reactive: false,
                can_focus: false,
            });
            actor.set_pivot_point(0.5, 0.5);
            actor.set_scale(0.7, 0.7);
            actor.hide();

            const heart = {
                actor,
                x: containerX + ((direction < 0 ? 32 : 52) + Math.random() * 12) * scale,
                y: containerY - 4 * scale,
                drift: (direction * 6 + (Math.random() * 2 - 1) * 10) * scale,
                distance: (MIN_FLOAT_DISTANCE +
                    Math.random() * (MAX_FLOAT_DISTANCE - MIN_FLOAT_DISTANCE)) * scale,
                duration: MIN_DURATION +
                    Math.floor(Math.random() * (MAX_DURATION - MIN_DURATION + 1)),
                staggerTimerId: 0,
                timeline: null,
                frameId: 0,
                completedId: 0,
            };
            actor.set_position(heart.x, heart.y);
            this._layoutManager.addChrome(actor, {
                affectsStruts: false,
                trackFullscreen: true,
            });
            this._hearts.add(heart);

            heart.staggerTimerId = GLib.timeout_add(
                GLib.PRIORITY_DEFAULT,
                index * HEART_STAGGER,
                () => {
                    heart.staggerTimerId = 0;
                    if (this._hearts.has(heart))
                        this._startHeart(heart);
                    return GLib.SOURCE_REMOVE;
                }
            );
        }
    }

    _startHeart(heart) {
        if (this._destroyed || !St.Settings.get().enable_animations) {
            this._removeHeart(heart);
            return;
        }

        heart.actor.show();
        heart.timeline = new Clutter.Timeline({
            actor: heart.actor,
            duration: heart.duration,
            repeat_count: 0,
        });
        heart.frameId = heart.timeline.connect('new-frame', timeline => {
            const progress = timeline.get_progress();
            const easedProgress = (1 - Math.cos(progress * Math.PI)) / 2;
            const scale = 0.7 + easedProgress * 0.6;
            const fadeProgress = Math.max(0, (progress - 0.35) / 0.65);
            const easedFade = fadeProgress * fadeProgress *
                (3 - 2 * fadeProgress);

            heart.actor.set_position(
                heart.x + heart.drift * easedProgress,
                heart.y - heart.distance * easedProgress
            );
            heart.actor.set_scale(scale, scale);
            heart.actor.opacity = Math.round(255 * (1 - easedFade));
        });
        heart.completedId = heart.timeline.connect(
            'completed',
            () => this._removeHeart(heart)
        );
        heart.timeline.start();
    }

    _removeHeart(heart) {
        if (!this._hearts.delete(heart))
            return;

        if (heart.staggerTimerId)
            GLib.source_remove(heart.staggerTimerId);

        if (heart.timeline) {
            if (heart.frameId)
                heart.timeline.disconnect(heart.frameId);
            if (heart.completedId)
                heart.timeline.disconnect(heart.completedId);
            heart.timeline.stop();
            heart.timeline = null;
        }

        this._layoutManager.removeChrome(heart.actor);
        heart.actor.destroy();
    }

    stop() {
        if (this._cooldownTimerId)
            GLib.source_remove(this._cooldownTimerId);
        this._cooldownTimerId = 0;
        this._onCooldown = false;

        for (const heart of [...this._hearts])
            this._removeHeart(heart);
    }

    destroy() {
        if (this._destroyed)
            return;

        this.stop();
        this._layoutManager = null;
        this._destroyed = true;
    }
}
