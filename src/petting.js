import Clutter from 'gi://Clutter';
import St from 'gi://St';

const REACTION_DURATION = 1500;
const TAIL_WAG_CYCLES = 4;
const TAIL_WAG_ANGLE = 22;

export class PettingReaction {
    constructor(pet, head, tail, openEyesIcon, closedEyesIcon, onComplete) {
        this._pet = pet;
        this._head = head;
        this._tail = tail;
        this._openEyesIcon = openEyesIcon;
        this._closedEyesIcon = closedEyesIcon;
        this._onComplete = onComplete;
        this._timeline = null;
        this._frameId = 0;
        this._completedId = 0;
        this._baseTranslationY = 0;
        this._baseTailAngle = 0;
    }

    setEyes(openEyesIcon, closedEyesIcon) {
        this._openEyesIcon = openEyesIcon;
        this._closedEyesIcon = closedEyesIcon;
    }

    get active() {
        return this._timeline !== null;
    }

    start(strength = 1) {
        if (this.active || !St.Settings.get().enable_animations)
            return false;

        this._baseTranslationY = this._pet.translation_y;
        this._baseTailAngle = this._tail.rotation_angle_z;
        this._head.set_gicon(this._closedEyesIcon);

        this._timeline = new Clutter.Timeline({
            actor: this._pet,
            duration: REACTION_DURATION,
            repeat_count: 0,
        });
        this._frameId = this._timeline.connect('new-frame', timeline => {
            const progress = timeline.get_progress();
            const firstBounce = progress < 0.5;
            const bouncePhase = firstBounce
                ? progress * 2
                : (progress - 0.5) * 2;
            const bounce = Math.sin(bouncePhase * Math.PI);
            const lift = bounce * bounce * (this.panda ? 2 : (firstBounce ? 6 : 3));

            this._pet.translation_y = this._baseTranslationY - lift * strength;
            this._tail.rotation_angle_z = this._baseTailAngle + strength *
                (this.panda ? -18 * bounce * bounce :
                    Math.sin(progress * Math.PI * 2 * TAIL_WAG_CYCLES) * TAIL_WAG_ANGLE);
        });
        this._completedId = this._timeline.connect('completed', () => {
            this._finish(true);
        });
        this._timeline.start();
        return true;
    }

    stop() {
        this._finish(false);
    }

    destroy() {
        this.stop();
        this._pet = null;
        this._head = null;
        this._tail = null;
        this._openEyesIcon = null;
        this._closedEyesIcon = null;
        this._onComplete = null;
    }

    _finish(notify) {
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

        this._pet.translation_y = this._baseTranslationY;
        this._tail.rotation_angle_z = this._baseTailAngle;
        this._head.set_gicon(this._openEyesIcon);

        if (notify)
            this._onComplete();
    }
}
