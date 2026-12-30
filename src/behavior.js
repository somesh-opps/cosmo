export const PetState = Object.freeze({
    IDLE: 'idle',
    HOME: 'home',
    FEEDING: 'feeding',
    LIFTED: 'lifted',
    WALKING: 'walking',
    SLEEPING: 'sleeping',
    CHASING: 'chasing',
    FETCHING: 'fetching',
    RETURNING: 'returning',
    DROPPING: 'dropping',
    CELEBRATING: 'celebrating',
});

export class BehaviorManager {
    constructor(onStateChange = null) {
        if (onStateChange !== null && typeof onStateChange !== 'function')
            throw new TypeError('onStateChange must be a function');

        this._currentState = PetState.IDLE;
        this._onStateChange = onStateChange;
    }

    get currentState() {
        return this._currentState;
    }

    setState(newState) {
        if (!Object.values(PetState).includes(newState))
            throw new Error(`Invalid pet state: ${newState}`);

        if (newState === this._currentState)
            return;

        const previousState = this._currentState;
        this._currentState = newState;
        this._onStateChange?.(newState, previousState);
    }

    destroy() {
        this._onStateChange = null;
    }
}
