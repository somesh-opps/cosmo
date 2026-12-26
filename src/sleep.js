import GLib from 'gi://GLib';

const MIN_AWAKE_DURATION = 3 * 60 * 1000;
const MAX_AWAKE_DURATION = 6 * 60 * 1000;
const MIN_SLEEP_DURATION = 1 * 60 * 1000;
const MAX_SLEEP_DURATION = 3 * 60 * 1000;

export class SleepScheduler {
    constructor(onSleepRequested, onWake) {
        if (typeof onSleepRequested !== 'function')
            throw new TypeError('onSleepRequested must be a function');
        if (typeof onWake !== 'function')
            throw new TypeError('onWake must be a function');

        this._onSleepRequested = onSleepRequested;
        this._onWake = onWake;
        this._sleepTimerId = 0;
        this._wakeTimerId = 0;
    }

    start() {
        this.stop();
        this._scheduleSleep();
    }

    startSleeping() {
        this.stop();
        this._wakeTimerId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            this._randomDuration(MIN_SLEEP_DURATION, MAX_SLEEP_DURATION),
            () => {
                this._wakeTimerId = 0;
                this._onWake();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    cancelSleepTimer() {
        if (this._wakeTimerId)
            GLib.source_remove(this._wakeTimerId);
        this._wakeTimerId = 0;
    }

    stop() {
        if (this._sleepTimerId)
            GLib.source_remove(this._sleepTimerId);
        if (this._wakeTimerId)
            GLib.source_remove(this._wakeTimerId);

        this._sleepTimerId = 0;
        this._wakeTimerId = 0;
    }

    destroy() {
        this.stop();
        this._onSleepRequested = null;
        this._onWake = null;
    }

    _scheduleSleep() {
        this._sleepTimerId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            this._randomDuration(MIN_AWAKE_DURATION, MAX_AWAKE_DURATION),
            () => {
                this._sleepTimerId = 0;
                this._onSleepRequested();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _randomDuration(minimum, maximum) {
        return minimum + Math.floor(Math.random() * (maximum - minimum + 1));
    }
}
