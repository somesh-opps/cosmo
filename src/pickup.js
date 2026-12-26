import Gio from 'gi://Gio';
import Clutter from 'gi://Clutter';
import St from 'gi://St';

export const PICKUP_SIZE = 96;
export const PICKUP_GROUND_X = 82;

const BALL_SIZE = 24;
const PICKUP_BALL_SIZE = 14;

// Ball center positions relative to the top-left corner of the 96x96
// pickup sprite, for a right-facing pickup. Coordinates are in pixels.
export const PICKUP_BALL_CENTERS = Object.freeze([
    Object.freeze({x: 82, y: 89}),
    Object.freeze({x: 82, y: 89}),
    Object.freeze({x: 82, y: 89}),
    Object.freeze({x: 82, y: 89}),
    Object.freeze({x: 82, y: 89}),
    Object.freeze({x: 84, y: 80}),
    Object.freeze({x: 86, y: 66}),
    Object.freeze({x: 86, y: 50}),
]);

// Display duration for each pickup frame in milliseconds.
const FRAME_DURATIONS = [250, 130, 130, 130, 150, 130, 130, 400];
const FRAME_STARTS = [];
let totalDuration = 0;
for (const duration of FRAME_DURATIONS) {
    FRAME_STARTS.push(totalDuration);
    totalDuration += duration;
}
const TOTAL_DURATION = totalDuration;
const COLLECTION_TIME = FRAME_STARTS[5];

const easeInOut = progress => (1 - Math.cos(progress * Math.PI)) / 2;

export function restoreBallTransforms(ballActor, saved) {
    if (!ballActor || !saved)
        return;

    ballActor.set_pivot_point(saved.ballPivot[0], saved.ballPivot[1]);
    ballActor.set_position(saved.ballX, saved.ballY);
    ballActor.set_scale(saved.ballScaleX, saved.ballScaleY);
    ballActor.rotation_angle_z = saved.ballRotation;
    ballActor.set_opacity(saved.ballOpacity);
}

export class PickupAnimation {
    constructor(
        extensionDir,
        container,
        pet,
        walkingActor,
        ballActor,
        onComplete = null
    ) {
        if (!extensionDir || !container || !pet || !ballActor)
            throw new TypeError(
                'extensionDir, container, pet and ballActor are required'
            );
        if (onComplete !== null && typeof onComplete !== 'function')
            throw new TypeError('onComplete must be a function');

        this._container = container;
        this._pet = pet;
        this._walkingActor = walkingActor ?? null;
        this._ballActor = ballActor;
        this._onComplete = onComplete;
        this._timeline = null;
        this._frameId = 0;
        this._completedId = 0;
        this._destroyed = false;
        this._facing = 1;
        this._saved = null;
        this._ballWidth = BALL_SIZE;
        this._ballHeight = BALL_SIZE;
        this._ballGroundBottom = 0;

        this.frames = [];
        for (let frame = 1; frame <= 8; frame++) {
            const file = extensionDir.resolve_relative_path(
                `assets/pickup/pickup-0${frame}.png`
            );
            if (!file.query_exists(null))
                throw new Error('Missing pickup frame: ' + file.get_path());

            this.frames.push(new Gio.FileIcon({file}));
        }
        this.currentFrame = -1;

        this.actor = new St.Icon({
            gicon: this.frames[0],
            icon_size: PICKUP_SIZE,
            reactive: false,
        });
        this.actor.set_position(0, 0);
        this.actor.set_size(PICKUP_SIZE, PICKUP_SIZE);
        this.actor.set_pivot_point(0.5, 0.5);
        this.actor.hide();
        this._container.add_child(this.actor);
    }

    get active() {
        return this._timeline !== null;
    }

    start(direction = 1) {
        if (this._destroyed || this._timeline ||
            !St.Settings.get().enable_animations ||
            !this._ballActor || !this._ballActor.visible)
            return false;

        const ballWidth = this._ballActor.get_width() || BALL_SIZE;
        const ballHeight = this._ballActor.get_height() || BALL_SIZE;
        const ballPivot = typeof this._ballActor.get_pivot_point === 'function'
            ? this._ballActor.get_pivot_point()
            : [0.5, 0.5];
        const pivot = Array.isArray(ballPivot) ? ballPivot : [0.5, 0.5];
        const ballX = this._ballActor.get_x();
        const ballY = this._ballActor.get_y();
        const ballScaleX = this._ballActor.scale_x;
        const ballScaleY = this._ballActor.scale_y;

        this._saved = {
            ballX,
            ballY,
            ballScaleX,
            ballScaleY,
            ballRotation: this._ballActor.rotation_angle_z,
            ballOpacity: this._ballActor.get_opacity(),
            ballPivot: pivot,
            petVisible: this._pet.visible,
            walkingVisible: this._walkingActor
                ? this._walkingActor.visible
                : false,
        };
        this._ballWidth = ballWidth;
        this._ballHeight = ballHeight;
        this._ballGroundBottom = ballY + ballHeight *
            (pivot[1] + (1 - pivot[1]) * ballScaleY);

        this._facing = direction < 0 ? -1 : 1;

        if (this._pet)
            this._pet.hide();
        if (this._walkingActor)
            this._walkingActor.hide();

        this.actor.scale_x = this._facing;
        this.actor.scale_y = 1;
        this.actor.show();

        this._ballActor.set_pivot_point(0.5, 0.5);
        this._ballActor.rotation_angle_z = 0;
        this._raiseBall();
        this._setFrame(0);
        this._applyBallForTime(0);

        this._timeline = new Clutter.Timeline({
            actor: this.actor,
            duration: TOTAL_DURATION,
            repeat_count: 0,
        });
        this._frameId = this._timeline.connect('new-frame', timeline => {
            this._onFrame(timeline.get_elapsed_time());
        });
        this._completedId = this._timeline.connect('completed', () => {
            this._finish(true);
        });
        this._timeline.start();
        return true;
    }

    stop() {
        return this._finish(false);
    }

    destroy() {
        if (this._destroyed)
            return;

        this.stop();
        if (this.actor) {
            if (this.actor.get_parent())
                this.actor.get_parent().remove_child(this.actor);
            this.actor.destroy();
            this.actor = null;
        }
        this.frames = [];
        this.currentFrame = -1;
        this._container = null;
        this._pet = null;
        this._walkingActor = null;
        this._ballActor = null;
        this._onComplete = null;
        this._destroyed = true;
    }

    _onFrame(elapsed) {
        if (!this._timeline || !this._saved)
            return;

        let frame = 0;
        for (let index = FRAME_STARTS.length - 1; index >= 0; index--) {
            if (elapsed >= FRAME_STARTS[index]) {
                frame = index;
                break;
            }
        }
        this._setFrame(frame);
        this._applyBallForTime(elapsed);
    }

    _setFrame(frame) {
        if (frame === this.currentFrame || !this.actor)
            return;

        this.currentFrame = frame;
        this.actor.set_gicon(this.frames[frame]);
    }

    _applyBallForTime(elapsed) {
        if (!this._ballActor || !this._saved)
            return;

        const width = this._ballWidth;
        const height = this._ballHeight;
        const saved = this._saved;

        if (elapsed < COLLECTION_TIME) {
            const progress = Math.max(
                0,
                Math.min(elapsed / COLLECTION_TIME, 1)
            );
            const eased = easeInOut(progress);
            const targetScaleX = PICKUP_BALL_SIZE / width;
            const targetScaleY = PICKUP_BALL_SIZE / height;
            const scaleX = saved.ballScaleX +
                (targetScaleX - saved.ballScaleX) * eased;
            const scaleY = saved.ballScaleY +
                (targetScaleY - saved.ballScaleY) * eased;
            const centerX = saved.ballX + width / 2;
            const centerY = this._ballGroundBottom - height * scaleY / 2;

            this._ballActor.set_scale(scaleX, scaleY);
            this._ballActor.set_position(
                centerX - width / 2,
                centerY - height / 2
            );
            return;
        }

        let frame = 0;
        for (let index = FRAME_STARTS.length - 1; index >= 0; index--) {
            if (elapsed >= FRAME_STARTS[index]) {
                frame = index;
                break;
            }
        }
        const local = PICKUP_BALL_CENTERS[frame];
        const localX = this._facing < 0
            ? PICKUP_SIZE - local.x
            : local.x;
        const center = this._localToBallParent(localX, local.y);
        const scaleX = PICKUP_BALL_SIZE / width;
        const scaleY = PICKUP_BALL_SIZE / height;

        this._ballActor.set_scale(scaleX, scaleY);
        this._ballActor.set_position(
            center.x - width / 2,
            center.y - height / 2
        );
    }

    _localToBallParent(localX, localY) {
        const containerPosition = typeof this._container
            .get_transformed_position === 'function'
            ? this._container.get_transformed_position()
            : [this._container.get_x(), this._container.get_y()];
        const stageX = containerPosition[0] + localX;
        const stageY = containerPosition[1] + localY;
        const parent = this._ballActor.get_parent();
        if (!parent)
            return {x: stageX, y: stageY};

        if (typeof parent.transform_stage_point === 'function') {
            const transformed = parent.transform_stage_point(stageX, stageY);
            if (Array.isArray(transformed)) {
                if (transformed.length >= 3 && transformed[0])
                    return {x: transformed[1], y: transformed[2]};
                if (transformed.length === 2)
                    return {x: transformed[0], y: transformed[1]};
            }
        }

        const parentPosition = typeof parent.get_transformed_position ===
            'function'
            ? parent.get_transformed_position()
            : [parent.get_x(), parent.get_y()];
        return {
            x: stageX - parentPosition[0],
            y: stageY - parentPosition[1],
        };
    }

    _raiseBall() {
        const parent = this._ballActor.get_parent();
        if (parent && typeof parent.set_child_above_sibling === 'function')
            parent.set_child_above_sibling(this._ballActor, null);
    }

    _finish(notify) {
        if (!this._timeline)
            return false;

        this._disconnectTimeline();

        if (this.actor) {
            this.actor.scale_x = 1;
            this.actor.scale_y = 1;
            this.actor.hide();
        }
        this.currentFrame = -1;

        const saved = this._saved;
        this._saved = null;

        if (notify) {
            // Successful pickup: keep the ball in the final mouth pose so the
            // carrying animation can take it over without a flash.
            if (this._pet)
                this._pet.hide();
            if (this._walkingActor)
                this._walkingActor.hide();

            const accepted = this._onComplete
                ? this._onComplete(saved)
                : false;
            if (accepted)
                return true;

            if (saved) {
                this._restoreVisibility(saved);
                restoreBallTransforms(this._ballActor, saved);
            }
            return true;
        }

        if (saved) {
            restoreBallTransforms(this._ballActor, saved);
            this._restoreVisibility(saved);
        }

        return true;
    }

    _restoreVisibility(saved) {
        if (this._pet) {
            if (saved.petVisible)
                this._pet.show();
            else
                this._pet.hide();
        }
        if (this._walkingActor) {
            if (saved.walkingVisible)
                this._walkingActor.show();
            else
                this._walkingActor.hide();
        }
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
