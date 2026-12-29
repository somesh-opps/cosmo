import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {restoreBallTransforms} from './pickup.js';

const SIZE = 96;
const BALL_SIZE = 24;
const GRIP_SIZE = 18;
const GRIP_HALF = GRIP_SIZE / 2;
const GROUND_Y = SIZE;

const ARRIVAL_DURATION = 120;
const LOWER_DURATION = 220;
const LOWER_POSE_SWITCH = 110;
const RECOVERY_DURATION = 200;
const RECOVERY_POSE_SWITCH = 110;
const RELEASE_TIME = ARRIVAL_DURATION + LOWER_DURATION;
const PHASE_DURATION =
    ARRIVAL_DURATION + LOWER_DURATION + RECOVERY_DURATION;

const POSE1_X = 86;
const POSE1_Y = 50;
const POSE2_X = 86;
const POSE2_Y = 67;

const GRAVITY = 1200;
const BOUNCE_RESTITUTION = 0.35;
const BOUNCE_COUNT = 2;
const MIN_BOUNCE_VELOCITY = 10;
const MIN_HORIZONTAL_TRAVEL = 12;
const MAX_HORIZONTAL_TRAVEL = 22;
const ROLL_DURATION = 250;
const BALL_GROW_DURATION = 280;
const BALL_VISIBLE_DURATION = 2000;
const BALL_FADE_DURATION = 350;
const RELEASE_SCALE = GRIP_SIZE / BALL_SIZE;
const EDGE_MARGIN = 1;

export class DroppingAnimation {
    constructor(
        layoutManager,
        container,
        pet,
        walking,
        pickup,
        ballActor,
        onComplete,
        onBallGone
    ) {
        if (typeof onComplete !== 'function')
            throw new TypeError('onComplete must be a function');
        if (onBallGone !== null && typeof onBallGone !== 'function')
            throw new TypeError('onBallGone must be a function');

        this._layoutManager = layoutManager;
        this._container = container;
        this._pet = pet;
        this._walking = walking;
        this._poseActor = pickup?.actor ?? null;
        this._pickup = pickup;
        this._ballActor = ballActor;
        this._onComplete = onComplete;
        this._onBallGone = onBallGone;
        this._destroyed = false;

        this._phaseTimeline = null;
        this._phaseFrameId = 0;
        this._phaseDoneId = 0;
        this._ballTimeline = null;
        this._ballFrameId = 0;
        this._ballDoneId = 0;
        this._fadeTimeline = null;
        this._fadeFrameId = 0;
        this._fadeDoneId = 0;
        this._fadeTimerId = 0;
        this._bounceStarts = [];
        this._bounceDurations = [];
        this._bounceVelocities = [];

        this._clearTransientState();
    }

    get active() {
        return this._running;
    }

    start(direction, handoff) {
        if (this._destroyed) {
            this._cleanupHandoff(handoff);
            return false;
        }
        if (this._running)
            return false;

        if (!St.Settings.get().enable_animations ||
            (direction !== -1 && direction !== 1) ||
            !handoff || !handoff.grip || !handoff.saved ||
            !this._container || !this._pet || !this._poseActor ||
            !this._ballActor || !this._layoutManager) {
            this._cleanupHandoff(handoff);
            return false;
        }

        const monitor = this._layoutManager.primaryMonitor;
        if (!monitor) {
            this._cleanupHandoff(handoff);
            return false;
        }

        this._monitor = monitor;
        this._scale = this._container.scale_x;
        this._ballSize = BALL_SIZE * this._scale;
        this._direction = direction;
        this._saved = handoff.saved;
        this._grip = handoff.grip;
        this._originX = Number.isFinite(handoff.originX)
            ? handoff.originX
            : this._container.get_x();
        this._originY = Number.isFinite(handoff.originY)
            ? handoff.originY
            : this._container.get_y();
        this._groundScreenY = Number.isFinite(handoff.groundY)
            ? handoff.groundY
            : this._originY + GROUND_Y * this._scale;

        this._running = true;
        this._released = false;
        this._poseReady = false;
        this._ballSettled = false;
        this._notifiedComplete = false;
        this._ballGone = false;
        this._currentPose = 0;

        if (this._walking) {
            this._walking.stop();
            if (this._walking.actor)
                this._walking.actor.hide();
        }

        this._pet.hide();
        this._poseActor.set_position(0, 0);
        this._poseActor.scale_x = direction;
        this._poseActor.show();
        this._setPose(1);

        this._ballActor.hide();
        this._ballActor.opacity = 0;

        const grip = this._grip;
        grip.show();
        grip.opacity = 255;
        grip.scale_x = direction;
        this._gripStartX = grip.get_x() + GRIP_HALF;
        this._gripStartY = grip.get_y() + GRIP_HALF;

        this._drawPhase(0);

        const timeline = new Clutter.Timeline({
            actor: this._container,
            duration: PHASE_DURATION,
            repeat_count: 0,
        });
        this._phaseTimeline = timeline;
        this._phaseFrameId = timeline.connect('new-frame', t => {
            this._drawPhase(t.get_elapsed_time());
        });
        this._phaseDoneId = timeline.connect('completed', () => {
            this._onPhaseCompleted();
        });
        timeline.start();
        return true;
    }

    stop() {
        const wasActive = this._running;
        if (!wasActive)
            return false;

        this._stopPhaseTimeline();
        this._stopBallTimeline();
        this._stopFade();

        if (this._fadeTimerId) {
            GLib.source_remove(this._fadeTimerId);
            this._fadeTimerId = 0;
        }

        if (this._grip)
            this._grip.hide();

        if (this._poseActor) {
            this._poseActor.hide();
            this._poseActor.scale_x = 1;
        }

        if (this._ballActor) {
            this._ballActor.hide();
            if (this._saved)
                restoreBallTransforms(this._ballActor, this._saved);
        }

        this._clearTransientState();
        return wasActive;
    }

    destroy() {
        if (this._destroyed)
            return;

        this.stop();
        this._layoutManager = null;
        this._container = null;
        this._pet = null;
        this._walking = null;
        this._poseActor = null;
        this._pickup = null;
        this._ballActor = null;
        this._onComplete = null;
        this._onBallGone = null;
        this._destroyed = true;
    }

    _cleanupHandoff(handoff) {
        if (!handoff)
            return;

        if (handoff.grip)
            handoff.grip.hide();

        if (this._ballActor && handoff.saved) {
            this._ballActor.hide();
            restoreBallTransforms(this._ballActor, handoff.saved);
        }
    }

    _clearTransientState() {
        this._running = false;
        this._released = false;
        this._poseReady = false;
        this._ballSettled = false;
        this._notifiedComplete = false;
        this._ballGone = false;
        this._saved = null;
        this._grip = null;
        this._direction = 1;
        this._originX = 0;
        this._originY = 0;
        this._groundScreenY = 0;
        this._gripStartX = 0;
        this._gripStartY = 0;
        this._currentPose = 0;
        this._monitor = null;
        this._ballStartX = 0;
        this._travelDistance = 0;
        this._ballTotalDuration = 0;
        this._fallTime = 0;
        this._releaseHeight = 0;
        this._bounceStarts = [];
        this._bounceDurations = [];
        this._bounceVelocities = [];
    }

    _stopPhaseTimeline() {
        const timeline = this._phaseTimeline;
        if (!timeline)
            return;

        if (this._phaseFrameId)
            timeline.disconnect(this._phaseFrameId);
        if (this._phaseDoneId)
            timeline.disconnect(this._phaseDoneId);

        timeline.stop();
        this._phaseTimeline = null;
        this._phaseFrameId = 0;
        this._phaseDoneId = 0;
    }

    _stopBallTimeline() {
        const timeline = this._ballTimeline;
        if (!timeline)
            return;

        if (this._ballFrameId)
            timeline.disconnect(this._ballFrameId);
        if (this._ballDoneId)
            timeline.disconnect(this._ballDoneId);

        timeline.stop();
        this._ballTimeline = null;
        this._ballFrameId = 0;
        this._ballDoneId = 0;
    }

    _stopFade() {
        const timeline = this._fadeTimeline;
        if (!timeline)
            return;

        if (this._fadeFrameId)
            timeline.disconnect(this._fadeFrameId);
        if (this._fadeDoneId)
            timeline.disconnect(this._fadeDoneId);

        timeline.stop();
        this._fadeTimeline = null;
        this._fadeFrameId = 0;
        this._fadeDoneId = 0;
    }

    _localX(baseX) {
        return this._direction < 0 ? SIZE - baseX : baseX;
    }

    _setPose(pose) {
        if (pose === this._currentPose)
            return;

        this._currentPose = pose;
        this._pickup.showPose(pose - 1);
    }

    _placeGrip(baseX, baseY) {
        const grip = this._grip;
        if (!grip)
            return;

        const x = this._localX(baseX);
        grip.set_position(x - GRIP_HALF, baseY - GRIP_HALF);
    }

    _drawPhase(elapsedMs) {
        if (!this._running)
            return;

        if (this._pickup.hasGripPoses) {
            const lower = (elapsedMs - ARRIVAL_DURATION) / LOWER_DURATION;
            const rise = 1 - (elapsedMs - RELEASE_TIME) / RECOVERY_DURATION;
            const t = Math.max(0, Math.min(1, lower, rise));
            const index = Math.round(this._pickup.dropPose * (1 - Math.cos(t * Math.PI)) / 2);
            if (!this._released && elapsedMs >= RELEASE_TIME) {
                this._placeGrip(...this._pickup.gripAt(this._pickup.dropPose));
                this._releaseBall();
            }
            this._setPose(1 + index);
            if (!this._released)
                this._placeGrip(...this._pickup.gripAt(index));
            return;
        }

        if (!this._released && elapsedMs >= RELEASE_TIME) {
            this._setPose(2);
            this._placeGrip(POSE2_X, POSE2_Y);
            this._releaseBall();
        }

        if (elapsedMs < ARRIVAL_DURATION) {
            const progress = elapsedMs / ARRIVAL_DURATION;
            const eased = progress * progress * (3 - 2 * progress);
            const targetX = this._localX(POSE1_X);
            const centerX = this._gripStartX +
                (targetX - this._gripStartX) * eased;
            const centerY = this._gripStartY +
                (POSE1_Y - this._gripStartY) * eased;

            this._setPose(1);
            if (this._grip) {
                this._grip.set_position(
                    centerX - GRIP_HALF,
                    centerY - GRIP_HALF
                );
            }
            return;
        }

        if (elapsedMs < RELEASE_TIME) {
            const lowerElapsed = elapsedMs - ARRIVAL_DURATION;
            if (lowerElapsed < LOWER_POSE_SWITCH) {
                this._setPose(1);
                this._placeGrip(POSE1_X, POSE1_Y);
            } else {
                this._setPose(2);
                this._placeGrip(POSE2_X, POSE2_Y);
            }
            return;
        }

        const recoveryElapsed = elapsedMs - RELEASE_TIME;
        if (recoveryElapsed < RECOVERY_POSE_SWITCH)
            this._setPose(2);
        else
            this._setPose(1);
    }

    _releaseBall() {
        const grip = this._grip;
        const ball = this._ballActor;
        if (!grip || !ball || !this._saved)
            return;

        const containerX = this._container.get_x();
        const containerY = this._container.get_y();
        const centerX = containerX + (grip.get_x() + GRIP_HALF) * this._scale;
        const centerY = containerY + (grip.get_y() + GRIP_HALF) * this._scale;

        grip.hide();

        ball.set_pivot_point(0.5, 0.5);
        ball.set_scale(RELEASE_SCALE, RELEASE_SCALE);
        ball.rotation_angle_z = 0;
        ball.opacity = 255;
        ball.set_position(
            centerX - this._ballSize / 2,
            centerY - this._ballSize / 2
        );
        ball.show();

        this._released = true;
        this._startBallPhysics(centerX, centerY);
    }

    _startBallPhysics(centerX, centerY) {
        const monitor = this._monitor;
        if (!monitor || !this._ballActor) {
            this._onBallPhysicsCompleted();
            return;
        }

        let startHeight = this._groundScreenY - (centerY + GRIP_HALF * this._scale);
        if (!Number.isFinite(startHeight) || startHeight < 0)
            startHeight = 0;

        const fallTime = Math.sqrt(2 * startHeight / GRAVITY);
        const impactVelocity = GRAVITY * fallTime;
        let bounceVelocity = impactVelocity * BOUNCE_RESTITUTION;
        let elapsed = fallTime;

        this._bounceStarts = [];
        this._bounceDurations = [];
        this._bounceVelocities = [];

        for (let index = 0; index < BOUNCE_COUNT; index++) {
            if (bounceVelocity <= MIN_BOUNCE_VELOCITY)
                break;

            const duration = 2 * bounceVelocity / GRAVITY;
            this._bounceStarts.push(elapsed);
            this._bounceDurations.push(duration);
            this._bounceVelocities.push(bounceVelocity);
            elapsed += duration;
            bounceVelocity *= BOUNCE_RESTITUTION;
        }

        const totalDuration = elapsed + ROLL_DURATION / 1000;
        const desiredTravel = MIN_HORIZONTAL_TRAVEL + Math.random() *
            (MAX_HORIZONTAL_TRAVEL - MIN_HORIZONTAL_TRAVEL);
        const maxRadius = this._ballSize / 2;
        const minCenter = monitor.x + maxRadius + EDGE_MARGIN;
        const maxCenter = monitor.x + monitor.width - maxRadius - EDGE_MARGIN;
        const available = this._direction > 0
            ? maxCenter - centerX
            : centerX - minCenter;

        this._ballStartX = centerX;
        this._travelDistance = Math.max(
            0,
            Math.min(desiredTravel, available)
        );
        this._fallTime = fallTime;
        this._releaseHeight = startHeight;
        this._ballTotalDuration = totalDuration;

        const timeline = new Clutter.Timeline({
            actor: this._ballActor,
            duration: Math.max(1, Math.ceil(totalDuration * 1000)),
            repeat_count: 0,
        });
        this._ballTimeline = timeline;
        this._ballFrameId = timeline.connect('new-frame', t => {
            this._updateBall(t.get_elapsed_time() / 1000);
        });
        this._ballDoneId = timeline.connect('completed', () => {
            this._updateBall(totalDuration);
            this._onBallPhysicsCompleted();
        });
        timeline.start();
    }

    _updateBall(elapsed) {
        if (!this._ballActor)
            return;

        const total = this._ballTotalDuration;
        const clamped = Math.max(0, Math.min(total, elapsed));
        const progress = total > 0 ? clamped / total : 1;
        const horizontal = progress * (2 - progress);
        const x = this._ballStartX +
            this._direction * this._travelDistance * horizontal;

        let height = 0;
        if (clamped < this._fallTime) {
            height = this._releaseHeight -
                0.5 * GRAVITY * clamped * clamped;
        } else {
            const starts = this._bounceStarts;
            for (let index = 0; index < starts.length; index++) {
                const local = clamped - starts[index];
                if (local < 0)
                    break;

                const duration = this._bounceDurations[index];
                if (local <= duration) {
                    const velocity = this._bounceVelocities[index];
                    height = velocity * local -
                        0.5 * GRAVITY * local * local;
                    break;
                }
            }
        }

        if (!(height > 0))
            height = 0;

        let growProgress = clamped * 1000 / BALL_GROW_DURATION;
        if (growProgress > 1)
            growProgress = 1;
        const easedGrow = growProgress * growProgress *
            (3 - 2 * growProgress);
        const scale = RELEASE_SCALE + (1 - RELEASE_SCALE) * easedGrow;
        const radius = this._ballSize / 2 * scale;
        const bottom = this._groundScreenY - height;
        let centerX = x;
        let centerY = bottom - radius;
        const monitor = this._monitor;

        if (monitor) {
            const minX = monitor.x + radius + EDGE_MARGIN;
            const maxX = monitor.x + monitor.width - radius - EDGE_MARGIN;
            if (minX <= maxX)
                centerX = Math.max(minX, Math.min(maxX, centerX));

            const minY = monitor.y + radius;
            const maxY = monitor.y + monitor.height - radius;
            if (minY <= maxY)
                centerY = Math.max(minY, Math.min(maxY, centerY));
        }

        this._ballActor.set_scale(scale, scale);
        this._ballActor.set_position(
            centerX - this._ballSize / 2,
            centerY - this._ballSize / 2
        );
        this._ballActor.rotation_angle_z =
            (centerX - this._ballStartX) /
            (this._ballSize / 2) * 180 / Math.PI;
    }

    _onPhaseCompleted() {
        this._stopPhaseTimeline();
        if (!this._running)
            return;

        this._drawPhase(PHASE_DURATION);
        if (this._poseActor) {
            this._poseActor.hide();
            this._poseActor.scale_x = 1;
        }
        if (this._pet)
            this._pet.show();

        this._poseReady = true;
        this._maybeCompleteDropping();
    }

    _onBallPhysicsCompleted() {
        this._stopBallTimeline();
        if (!this._running)
            return;

        this._ballSettled = true;
        this._fadeTimerId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            BALL_VISIBLE_DURATION,
            () => {
                this._fadeTimerId = 0;
                if (this._running && !this._destroyed)
                    this._startBallFade();
                return GLib.SOURCE_REMOVE;
            }
        );
        this._maybeCompleteDropping();
    }

    _maybeCompleteDropping() {
        if (!this._running || this._notifiedComplete ||
            !this._poseReady || !this._ballSettled)
            return;

        this._notifiedComplete = true;
        const callback = this._onComplete;
        if (callback)
            callback();
    }

    _startBallFade() {
        if (!this._ballActor || !this._saved || this._fadeTimeline) {
            this._finishBallFade();
            return;
        }

        const timeline = new Clutter.Timeline({
            actor: this._ballActor,
            duration: BALL_FADE_DURATION,
            repeat_count: 0,
        });
        this._fadeTimeline = timeline;
        this._fadeFrameId = timeline.connect('new-frame', t => {
            if (this._ballActor)
                this._ballActor.opacity = Math.round(255 * (1 - t.get_progress()));
        });
        this._fadeDoneId = timeline.connect('completed', () => {
            this._finishBallFade();
        });
        timeline.start();
    }

    _finishBallFade() {
        this._stopFade();
        if (!this._running)
            return;

        const ball = this._ballActor;
        const saved = this._saved;
        this._grip = null;
        this._running = false;
        this._ballGone = true;

        if (ball) {
            ball.hide();
            if (saved)
                restoreBallTransforms(ball, saved);
        }

        this._saved = null;
        this._bounceStarts = [];
        this._bounceDurations = [];
        this._bounceVelocities = [];

        const callback = this._onBallGone;
        if (callback)
            callback();
    }
}
