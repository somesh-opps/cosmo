import GLib from 'gi://GLib';

const SLEEP_DELAY = 25000;
const SLEEP_DURATION = 15000;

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
            SLEEP_DURATION,
            () => {
                this._wakeTimerId = 0;
                this._onWake();
                this._scheduleSleep();
                return GLib.SOURCE_REMOVE;
            }
        );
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
            SLEEP_DELAY,
            () => {
                this._sleepTimerId = 0;
                this._onSleepRequested();
                return GLib.SOURCE_REMOVE;
            }
        );
    }
}
