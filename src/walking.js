import Gio from 'gi://Gio';
import Clutter from 'gi://Clutter';
import St from 'gi://St';

const SIZE = 96;
const FRAME_DURATION = 110;

export class WalkingAnimation {
    constructor(extensionDir) {
        this.frames = [];

        for (let frame = 1; frame <= 8; frame++) {
            const file = extensionDir.resolve_relative_path(
                `assets/walking/walk-0${frame}.png`
            );
            if (!file.query_exists(null))
                throw new Error('Missing walking frame: ' + file.get_path());

            this.frames.push(new Gio.FileIcon({file}));
        }

        this.currentFrame = 0;
        this.actor = new St.Icon({
            gicon: this.frames[this.currentFrame],
            icon_size: SIZE,
            reactive: false,
        });
        this.actor.set_size(SIZE, SIZE);
        this.actor.set_pivot_point(0.5, 0.5);

        this.timeline = new Clutter.Timeline({
            actor: this.actor,
            duration: FRAME_DURATION * this.frames.length,
            repeat_count: -1,
        });
        this.frameId = this.timeline.connect('new-frame', timeline => {
            const frame = Math.min(
                Math.floor(timeline.get_progress() * this.frames.length),
                this.frames.length - 1
            );
            if (frame === this.currentFrame)
                return;

            this.currentFrame = frame;
            this.actor.set_gicon(this.frames[frame]);
        });
    }

    setMirrored(mirrored) {
        this.actor.scale_x = mirrored ? -1 : 1;
    }

    setSpeed(multiplier) {
        if (!Number.isFinite(multiplier) || multiplier <= 0)
            throw new RangeError('Walking speed multiplier must be positive');

        this.timeline.set_duration(
            Math.round(FRAME_DURATION * this.frames.length / multiplier)
        );
    }

    start() {
        this.timeline.start();
    }

    stop() {
        this.timeline.stop();
    }

    destroy() {
        this.stop();
        this.timeline.disconnect(this.frameId);
        this.timeline = null;
        this.frameId = 0;
        this.actor.destroy();
        this.actor = null;
        this.frames = [];
    }
}
