import now from './Now'
import type {Tween} from './Tween'

/**
 * Options accepted by the {@link Group} constructor as an alternative to
 * passing tweens directly.
 */
export interface GroupOptions {
	/** Playback rate multiplier of the group's independent clock (default: 1). */
	timeScale?: number
	/** Alias for {@link GroupOptions.timeScale}. */
	speed?: number
	/** Alias for {@link GroupOptions.timeScale}. */
	rate?: number
	/** Alias for {@link GroupOptions.timeScale}. */
	playbackRate?: number
	/** Initial logical time of the clock, in milliseconds (default: 0). */
	currentTime?: number
}

/**
 * Controlling groups of tweens
 *
 * Using the TWEEN singleton to manage your tweens can cause issues in large apps with many components.
 * In these cases, you may want to create your own smaller groups of tween
 *
 * ## Independent logical clocks
 *
 * Every group owns its own logical clock. By default the group behaves exactly
 * as before: the `time` argument passed to {@link Group.update} is forwarded
 * to its tweens as an absolute timeline timestamp.
 *
 * As soon as a playback rate is configured (via {@link Group.setTimeScale} or
 * the {@link Group.timeScale} property), the group switches to clock mode:
 * `update(wallTime)` treats its argument as a wall-clock frame timestamp and
 * advances the group's logical clock by the elapsed wall time multiplied by
 * the current rate. Several groups sharing one render loop can therefore run
 * at different rates while receiving the same frame timestamp:
 *
 * ```js
 * const sceneA = new Group()
 * const sceneB = new Group()
 * sceneA.setTimeScale(1)
 * sceneB.setTimeScale(2)
 *
 * function renderLoop(wallTime) {
 *   requestAnimationFrame(renderLoop)
 *   sceneA.update(wallTime)
 *   sceneB.update(wallTime)
 * }
 * ```
 *
 * The logical time is accumulated, never recomputed from the wall clock and
 * the rate, so changing the rate between frames keeps every running tween's
 * position continuous. Tweens started without an explicit start time while
 * belonging to a clock-enabled group start at the group's current logical
 * time, so animations added later join their scene at the scene's present
 * moment.
 */
export default class Group {
	private _tweens: Record<string, Tween> = {}
	private _tweensAddedDuringUpdate: Record<string, Tween> = {}

	/**
	 * Logical time of this group's independent clock, in milliseconds.
	 *
	 * In the default (legacy) mode this stays `0`; the time forwarded to
	 * tweens is the argument of {@link Group.update}. Once a playback rate is
	 * configured it is the accumulated, rate-scaled scene time.
	 */
	private _clockTime = 0
	/** Wall-clock timestamp of the previous clock-driven frame; `null` before the first one. */
	private _clockLastWallTime: number | null = null
	/** Playback rate multiplier applied to each wall-clock delta. */
	private _timeScale = 1
	/** Whether {@link Group.update} drives the independent clock instead of forwarding its argument. */
	private _clockEnabled = false

	constructor(...tweens: Tween[])
	constructor(options: GroupOptions)
	constructor(...args: Array<Tween | GroupOptions>) {
		for (const arg of args) {
			if (arg !== null && typeof arg === 'object' && typeof (arg as Tween).getId !== 'function') {
				this._applyOptions(arg as GroupOptions)
			} else {
				this.add(arg as Tween)
			}
		}
	}

	private _applyOptions(options: GroupOptions): void {
		const scale = options.timeScale ?? options.speed ?? options.rate ?? options.playbackRate
		if (scale !== undefined) this.setTimeScale(scale)
		if (options.currentTime !== undefined) this.resetClock(options.currentTime)
	}

	getAll(): Array<Tween> {
		return Object.keys(this._tweens).map(tweenId => this._tweens[tweenId])
	}

	removeAll(): void {
		this._tweens = {}
	}

	add(...tweens: Tween[]): void {
		for (const tween of tweens) {
			// Remove from any other group first, a tween can only be in one group at a time.
			// @ts-expect-error library internal access
			tween._group?.remove(tween)

			// @ts-expect-error library internal access
			tween._group = this

			this._tweens[tween.getId()] = tween
			this._tweensAddedDuringUpdate[tween.getId()] = tween
		}
	}

	remove(...tweens: Tween[]): void {
		for (const tween of tweens) {
			// @ts-expect-error library internal access
			tween._group = undefined

			delete this._tweens[tween.getId()]
			delete this._tweensAddedDuringUpdate[tween.getId()]
		}
	}

	/** Return true if all tweens in the group are not paused or playing. */
	allStopped() {
		return this.getAll().every(tween => !tween.isPlaying())
	}

	/**
	 * Whether this group's independent logical clock is active.
	 *
	 * The clock is activated the first time a playback rate is configured
	 * (through {@link Group.setTimeScale}, the {@link Group.timeScale} setter
	 * or one of the speed/rate/playbackRate aliases, or the constructor
	 * options).
	 */
	isClockEnabled(): boolean {
		return this._clockEnabled
	}

	/**
	 * Current logical time of the group's clock, in milliseconds.
	 *
	 * This is the time at which a tween started without an explicit start
	 * time is anchored while the clock is enabled.
	 */
	getCurrentTime(): number {
		return this._clockTime
	}

	/** Alias of {@link Group.getCurrentTime}. */
	getTime(): number {
		return this._clockTime
	}

	/** Current playback rate multiplier of the group's clock (default: `1`). */
	getTimeScale(): number {
		return this._timeScale
	}

	/**
	 * Set the playback rate of the group's independent clock and activate
	 * clock mode.
	 *
	 * - `1` advances the clock in real time.
	 * - `2` (or any value greater than `1`) advances it faster than the wall
	 *   clock.
	 * - `0` freezes the clock (and therefore every tween in the group).
	 * - Negative values are accepted but tween timelines are designed to move
	 *   forward; use `yoyo` for reversed playback.
	 *
	 * Changing the rate between frames never resets the accumulated logical
	 * time, so running animations keep their position continuous; only the
	 * delta accumulated by subsequent frames uses the new rate.
	 */
	setTimeScale(timeScale: number): this {
		const scale = Number(timeScale)
		if (!Number.isFinite(scale)) return this

		this._timeScale = scale
		this._clockEnabled = true
		return this
	}

	/**
	 * Playback rate multiplier of the group's independent clock. Setting it
	 * activates clock mode; see {@link Group.setTimeScale}.
	 */
	get timeScale(): number {
		return this._timeScale
	}

	set timeScale(timeScale: number) {
		this.setTimeScale(timeScale)
	}

	/** Alias of {@link Group.getTimeScale}. */
	getSpeed(): number {
		return this._timeScale
	}

	/** Alias of {@link Group.setTimeScale}. */
	setSpeed(speed: number): this {
		return this.setTimeScale(speed)
	}

	get speed(): number {
		return this._timeScale
	}

	set speed(speed: number) {
		this.setTimeScale(speed)
	}

	/** Alias of {@link Group.getTimeScale}. */
	getRate(): number {
		return this._timeScale
	}

	/** Alias of {@link Group.setTimeScale}. */
	setRate(rate: number): this {
		return this.setTimeScale(rate)
	}

	get rate(): number {
		return this._timeScale
	}

	set rate(rate: number) {
		this.setTimeScale(rate)
	}

	/** Alias of {@link Group.getTimeScale}. */
	getPlaybackRate(): number {
		return this._timeScale
	}

	/** Alias of {@link Group.setTimeScale}. */
	setPlaybackRate(playbackRate: number): this {
		return this.setTimeScale(playbackRate)
	}

	get playbackRate(): number {
		return this._timeScale
	}

	set playbackRate(playbackRate: number) {
		this.setTimeScale(playbackRate)
	}

	/**
	 * Reset the group's logical clock to `time` (default `0`) and clear the
	 * wall-clock baseline. The next {@link Group.update} frame establishes a
	 * fresh baseline without advancing the clock.
	 */
	resetClock(time: number = 0): this {
		this._clockTime = time
		this._clockLastWallTime = null
		return this
	}

	/**
	 * Advance the logical clock by the wall-clock delta since the previous
	 * frame, multiplied by the current time scale.
	 *
	 * The first frame only establishes the wall-clock baseline and advances
	 * nothing, so a clock-driven scene whose frames start at an arbitrary
	 * wall timestamp still begins its logical timeline at `0` (or at the time
	 * given to {@link Group.resetClock}).
	 */
	private _advanceClock(wallTime: number): number {
		if (this._clockLastWallTime === null) {
			this._clockLastWallTime = wallTime
			return this._clockTime
		}

		const wallDelta = wallTime - this._clockLastWallTime
		this._clockLastWallTime = wallTime

		// Wall-clock frames are monotonic; ignore duplicate or out-of-order
		// timestamps rather than moving the logical clock backwards.
		if (wallDelta > 0) {
			this._clockTime += wallDelta * this._timeScale
		}

		return this._clockTime
	}

	update(time?: number): void
	/**
	 * @deprecated The `preserve` parameter is now defaulted to `true` and will
	 * be removed in a future major release, at which point all tweens of a
	 * group will always be preserved when calling update. To migrate, always
	 * use `group.add(tween)` or `group.remove(tween)` to manually add or remove
	 * tweens, and do not rely on tweens being automatically added or removed.
	 */
	update(time?: number, preserve?: boolean): void
	update(time: number = now(), preserve = true): void {
		// In clock mode `time` is a wall-clock frame timestamp; convert it to
		// the group's independent logical time before updating tweens. The
		// clock must advance even when the group currently has no tweens, so
		// that animations added later start at the scene's current time.
		const updateTime = this._clockEnabled ? this._advanceClock(time) : time

		let tweenIds = Object.keys(this._tweens)

		if (tweenIds.length === 0) return

		// Tweens are updated in "batches". If you add a new tween during an
		// update, then the new tween will be updated in the next batch.
		// If you remove a tween during an update, it may or may not be updated.
		// However, if the removed tween was added during the current batch,
		// then it will not be updated.
		while (tweenIds.length > 0) {
			this._tweensAddedDuringUpdate = {}

			for (let i = 0; i < tweenIds.length; i++) {
				const tween = this._tweens[tweenIds[i]]
				const autoStart = !preserve

				if (tween && tween.update(updateTime, autoStart) === false && !preserve) this.remove(tween)
			}

			tweenIds = Object.keys(this._tweensAddedDuringUpdate)
		}
	}
}
