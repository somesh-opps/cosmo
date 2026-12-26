import GLib from 'gi://GLib';
import St from 'gi://St';
import {restoreBallTransforms} from './pickup.js';

export const CARRY_SPRITE_SIZE = 96;
export const CARRY_BALL_SIZE = 14;
export const CARRY_DURATION = 3000;
export const CARRY_WALK_SPEED = 1.5;

// Ball center positions relative to the top-left corner of the 96x96
// walking sprite, for a right-facing carry. Coordinates are in pixels.
export const CARRY_BALL_CENTERS = Object.freeze([
    Object.freeze({x: 85, y: 52}),
    Object.freeze({x: 85, y: 52}),
    Object.freeze({x: 85, y: 52}),
    Object.freeze({x: 85, y: 52}),
    Object.freeze({x: 85, y: 52}),
    Object.freeze({x: 85, y: 52}),
    Object.freeze({x: 85, y: 52}),
    Object.freeze({x: 85, y: 52}),
]);

const BALL_SIZE = 24;

export class CarryingAnimation {
    constructor(container, pet, walking, ballActor, onComplete = null) {
        if (!container || !pet || !walking || !walking.actor || !ballActor)
            throw new TypeError(
                'container, pet, walking and ballActor are required'
            );
        if (onComplete !== null && typeof onComplete !== 'function')
            throw new TypeError('onComplete must be a function');

        this._container = container;
        this._pet = pet;
        this._walking = walking;
        this._walkingActor = walking.actor;
        this._ballActor = ballActor;
        this._onComplete = onComplete;
        this._active = false;
        this._destroyed = false;
        this._direction = 1;
        this._saved = null;
        this._ballWidth = BALL_SIZE;
        this._ballHeight = BALL_SIZE;
        this._walkingTimeline = null;
        this._frameId = 0;
        this._timerId = 0;
    }

    get active() {
        return this._active;
    }

    start(direction = 1, originalBallState = null) {
        if (this._destroyed || this._active ||
            !St.Settings.get().enable_animations ||
            !this._ballActor || !this._ballActor.visible ||
            !this._walking || !this._walkingActor ||
            !this._walking.timeline) {
            if (originalBallState)
                restoreBallTransforms(this._ballActor, originalBallState);
            return false;
        }

        const ballWidth = this._ballActor.get_width() || BALL_SIZE;
        const ballHeight = this._ballActor.get_height() || BALL_SIZE;
        const ballState = originalBallState
            ? {
                ballX: originalBallState.ballX,
                ballY: originalBallState.ballY,
                ballScaleX: originalBallState.ballScaleX,
                ballScaleY: originalBallState.ballScaleY,
                ballRotation: originalBallState.ballRotation,
                ballOpacity: originalBallState.ballOpacity,
                ballPivot: [
                    originalBallState.ballPivot[0],
                    originalBallState.ballPivot[1],
                ],
            }
            : this._captureBallState();
        ballState.petVisible = this._pet.visible;
        ballState.walkingVisible = this._walkingActor.visible;
        ballState.mirrored = this._walkingActor.scale_x < 0;

        this._saved = ballState;
        this._ballWidth = ballWidth;
        this._ballHeight = ballHeight;
        this._direction = direction < 0 ? -1 : 1;
        this._active = true;

        if (this._pet)
            this._pet.hide();
        this._walkingActor.show();
        this._walking.setMirrored(this._direction < 0);
        this._walking.setSpeed(CARRY_WALK_SPEED);

        this._ballActor.set_pivot_point(0.5, 0.5);
        this._ballActor.rotation_angle_z = 0;
        this._raiseBall();

        this._walkingTimeline = this._walking.timeline;
        this._frameId = this._walkingTimeline.connect('new-frame', () => {
            if (this._active)
                this.updatePosition();
        });
        this._walking.start();
        this.updatePosition();

        this._timerId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            CARRY_DURATION,
            () => {
                this._timerId = 0;
                if (this._active)
                    this._finish(true);
                return GLib.SOURCE_REMOVE;
            }
        );
        return true;
    }

    updatePosition() {
        if (!this._active || !this._ballActor || !this._walking ||
            !this._walkingActor)
            return;

        const frameCount = CARRY_BALL_CENTERS.length;
        const currentFrame = Number.isFinite(this._walking.currentFrame)
            ? this._walking.currentFrame
            : 0;
        const frame = Math.max(0, Math.min(currentFrame, frameCount - 1));
        const position = CARRY_BALL_CENTERS[frame];
        const localX = this._direction < 0
            ? CARRY_SPRITE_SIZE - position.x
            : position.x;
        const center = this._localToBallParent(localX, position.y);
        const width = this._ballWidth;
        const height = this._ballHeight;

        this._ballActor.set_scale(
            CARRY_BALL_SIZE / width,
            CARRY_BALL_SIZE / height
        );
        this._ballActor.set_position(
            center.x - width / 2,
            center.y - height / 2
        );
    }

    stop() {
        return this._finish(false);
    }

    destroy() {
        if (this._destroyed)
            return;

        this.stop();
        this._container = null;
        this._pet = null;
        this._walking = null;
        this._walkingActor = null;
        this._ballActor = null;
        this._onComplete = null;
        this._destroyed = true;
    }

    _captureBallState() {
        const rawPivot = typeof this._ballActor.get_pivot_point === 'function'
            ? this._ballActor.get_pivot_point()
            : [0.5, 0.5];
        const pivot = Array.isArray(rawPivot) ? rawPivot : [0.5, 0.5];
        return {
            ballX: this._ballActor.get_x(),
            ballY: this._ballActor.get_y(),
            ballScaleX: this._ballActor.scale_x,
            ballScaleY: this._ballActor.scale_y,
            ballRotation: this._ballActor.rotation_angle_z,
            ballOpacity: this._ballActor.get_opacity(),
            ballPivot: [pivot[0], pivot[1]],
        };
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
        if (!this._active)
            return false;

        this._active = false;
        if (this._timerId)
            GLib.source_remove(this._timerId);
        this._timerId = 0;

        if (this._walkingTimeline && this._frameId)
            this._walkingTimeline.disconnect(this._frameId);
        this._frameId = 0;
        this._walkingTimeline = null;

        const saved = this._saved;
        this._saved = null;

        if (this._walking) {
            this._walking.stop();
            this._walking.setSpeed(1);
            if (saved && saved.mirrored !== undefined)
                this._walking.setMirrored(saved.mirrored);
        }
        if (this._ballActor && saved)
            restoreBallTransforms(this._ballActor, saved);
        if (this._walkingActor)
            this._walkingActor.hide();
        if (this._pet) {
            if (saved && saved.petVisible)
                this._pet.show();
            else
                this._pet.hide();
        }

        if (notify && this._onComplete)
            this._onComplete();

        return true;
    }
}
