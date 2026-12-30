import GLib from 'gi://GLib';

// Seconds, ordered to match the choices in the Naps preferences group.
const AWAKE_RANGES = [
    [480, 720],
    [180, 360],
    [60, 120],
];
const NAP_RANGES = [
    [20, 40],
    [60, 180],
    [180, 300],
];

export class SleepScheduler {
    constructor(settings, onSleepRequested, onWake) {
        if (typeof onSleepRequested !== 'function')
            throw new TypeError('onSleepRequested must be a function');
        if (typeof onWake !== 'function')
            throw new TypeError('onWake must be a function');

        this._onSleepRequested = onSleepRequested;
        this._onWake = onWake;
        this._sleepTimerId = 0;
        this._wakeTimerId = 0;
        this._settings = settings;
        this._frequencyId = settings.connect('changed::nap-frequency', () => {
            // Don't interrupt a nap or restart a paused or already due timer.
            if (this._sleepTimerId)
                this.start();
        });
    }

    start() {
        this.stop();
        this._scheduleSleep();
    }

    startSleeping(lengthScale = 1) {
        this.stop();
        this._wakeTimerId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            Math.round(this._durationMs('nap-length', NAP_RANGES) * lengthScale),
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
        if (this._frequencyId)
            this._settings.disconnect(this._frequencyId);
        this._frequencyId = 0;
        this._settings = null;
        this.stop();
        this._onSleepRequested = null;
        this._onWake = null;
    }

    _scheduleSleep() {
        this._sleepTimerId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            this._durationMs('nap-frequency', AWAKE_RANGES),
            () => {
                this._sleepTimerId = 0;
                this._onSleepRequested();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _durationMs(key, ranges) {
        const [min, max] = ranges[this._settings.get_uint(key)] ?? ranges[1];
        return min * 1000 + Math.floor(Math.random() * ((max - min) * 1000 + 1));
    }
}
