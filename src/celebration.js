import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';

const CELEBRATION_DURATION = 2000;
const HAPPY_EYES_DURATION = 1200;
const TAIL_WAG_CYCLES = 6;
const TAIL_WAG_ANGLE = 22;
const TAIL_FADE_START = 0.6;
const BOUNCE_HEIGHT = 5;
const BOUNCE_WINDOWS = [
    [0.05, 0.43],
    [0.47, 0.85],
];
const SQUASH_SCALE_X = 0.02;
const STRETCH_SCALE_Y = 0.025;
const HEAD_TILT_ANGLE = 4;
const SECOND_HEART_DELAY = 700;

export class CelebrationAnimation {
    constructor(
        container,
        pet,
        head,
        tail,
        openEyesIcon,
        closedEyesIcon,
        heartEffects,
        getDirection,
        onComplete
    ) {
        if (typeof getDirection !== 'function')
            throw new TypeError('getDirection must be a function');
        if (typeof onComplete !== 'function')
            throw new TypeError('onComplete must be a function');

        this._container = container;
        this._pet = pet;
        this._head = head;
        this._tail = tail;
        this._openEyesIcon = openEyesIcon;
        this._closedEyesIcon = closedEyesIcon;
        this._heartEffects = heartEffects;
        this._getDirection = getDirection;
        this._onComplete = onComplete;
        this._destroyed = false;

        this._timeline = null;
        this._frameId = 0;
        this._completedId = 0;
        this._heartTimerId = 0;
        this._eyesOpen = false;
        this._basePetTranslationY = 0;
        this._basePetScaleX = 1;
        this._basePetScaleY = 1;
        this._basePetPivot = [0.5, 1];
        this._baseHeadRotation = 0;
        this._baseTailRotation = 0;
    }

    setEyes(openEyesIcon, closedEyesIcon) {
        this._openEyesIcon = openEyesIcon;
        this._closedEyesIcon = closedEyesIcon;
    }

    get active() {
        return this._timeline !== null;
    }

    start() {
        if (this._destroyed || this.active ||
            !St.Settings.get().enable_animations)
            return false;
        if (!this._pet || !this._head || !this._tail ||
            !this._openEyesIcon || !this._closedEyesIcon)
            return false;

        this._basePetTranslationY = this._pet.translation_y;
        this._basePetScaleX = this._pet.scale_x;
        this._basePetScaleY = this._pet.scale_y;
        this._basePetPivot = this._pet.get_pivot_point();
        this._baseHeadRotation = this._head.rotation_angle_z;
        this._baseTailRotation = this._tail.rotation_angle_z;
        this._eyesOpen = false;

        this._pet.set_pivot_point(0.5, 1.0);
        this._head.set_gicon(this._closedEyesIcon);
        this._spawnHearts();

        this._heartTimerId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            SECOND_HEART_DELAY,
            () => {
                this._heartTimerId = 0;
                if (!this._destroyed && this.active)
                    this._spawnHearts();
                return GLib.SOURCE_REMOVE;
            }
        );

        const timeline = new Clutter.Timeline({
            actor: this._pet,
            duration: CELEBRATION_DURATION,
            repeat_count: 0,
        });
        this._timeline = timeline;
        this._frameId = timeline.connect('new-frame', t => {
            this._update(t.get_elapsed_time(), t.get_progress());
        });
        this._completedId = timeline.connect('completed', () => {
            this._finish(true);
        });
        timeline.start();
        return true;
    }

    stop() {
        const wasActive = this.active;

        if (this._heartTimerId) {
            GLib.source_remove(this._heartTimerId);
            this._heartTimerId = 0;
        }

        if (!this._timeline)
            return wasActive;

        this._disconnectTimeline();
        this._restoreActors();
        return true;
    }

    destroy() {
        if (this._destroyed)
            return;

        this.stop();
        this._container = null;
        this._pet = null;
        this._head = null;
        this._tail = null;
        this._openEyesIcon = null;
        this._closedEyesIcon = null;
        this._heartEffects = null;
        this._getDirection = null;
        this._onComplete = null;
        this._destroyed = true;
    }

    _spawnHearts() {
        if (!this._heartEffects || !this._container)
            return;

        const direction = this._getDirection();
        this._heartEffects.spawn(
            this._container.get_x(),
            this._container.get_y(),
            direction < 0 ? -1 : 1,
            this._container.scale_x
        );
    }

    _update(elapsedMs, progress) {
        if (!this._eyesOpen && elapsedMs >= HAPPY_EYES_DURATION) {
            this._eyesOpen = true;
            this._head.set_gicon(this._openEyesIcon);
        }

        const fade = progress < TAIL_FADE_START
            ? 1
            : Math.max(
                0,
                1 - (progress - TAIL_FADE_START) /
                    (1 - TAIL_FADE_START)
            );
        const easedFade = fade * fade * (3 - 2 * fade);
        const tailAngle = Math.sin(
            progress * 2 * Math.PI * TAIL_WAG_CYCLES
        ) * TAIL_WAG_ANGLE * easedFade;
        this._tail.rotation_angle_z = this._baseTailRotation +
            (this.panda ? -10 * (1 - Math.cos(6 * Math.PI * progress)) * easedFade : tailAngle);

        const tiltAngle = Math.sin(progress * Math.PI) * HEAD_TILT_ANGLE;
        this._head.rotation_angle_z = this._baseHeadRotation + tiltAngle;

        let lift = 0;
        let scaleX = 1;
        let scaleY = 1;
        for (let index = 0; index < BOUNCE_WINDOWS.length; index++) {
            const start = BOUNCE_WINDOWS[index][0];
            const end = BOUNCE_WINDOWS[index][1];
            if (progress < start || progress > end)
                continue;

            const phase = (progress - start) / (end - start);
            const sine = Math.sin(phase * Math.PI);
            const normalized = sine * sine;
            lift = normalized * BOUNCE_HEIGHT;
            scaleX = 1 - normalized * SQUASH_SCALE_X;
            scaleY = 1 + normalized * STRETCH_SCALE_Y;
            break;
        }

        this._pet.translation_y = this._basePetTranslationY - lift;
        this._pet.set_scale(
            this._basePetScaleX * scaleX,
            this._basePetScaleY * scaleY
        );
    }

    _finish(notify) {
        if (!this._timeline)
            return;

        this._disconnectTimeline();
        if (this._heartTimerId) {
            GLib.source_remove(this._heartTimerId);
            this._heartTimerId = 0;
        }

        this._restoreActors();

        if (notify) {
            const callback = this._onComplete;
            if (callback)
                callback();
        }
    }

    _disconnectTimeline() {
        const timeline = this._timeline;
        if (!timeline)
            return;

        if (this._frameId)
            timeline.disconnect(this._frameId);
        if (this._completedId)
            timeline.disconnect(this._completedId);

        timeline.stop();
        this._timeline = null;
        this._frameId = 0;
        this._completedId = 0;
    }

    _restoreActors() {
        if (this._pet) {
            this._pet.translation_y = this._basePetTranslationY;
            this._pet.set_scale(this._basePetScaleX, this._basePetScaleY);
            this._pet.set_pivot_point(...this._basePetPivot);
        }
        if (this._head) {
            this._head.rotation_angle_z = this._baseHeadRotation;
            this._head.set_gicon(this._openEyesIcon);
        }
        if (this._tail)
            this._tail.rotation_angle_z = this._baseTailRotation;

        this._eyesOpen = true;
    }
}
