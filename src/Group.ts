import now from './Now'
import type {Tween} from './Tween'

/**
 * Controlling groups of tweens
 *
 * Using the TWEEN singleton to manage your tweens can cause issues in large apps with many components.
 * In these cases, you may want to create your own smaller groups of tween
 */
export default class Group {
	private _tweens: Record<string, Tween> = {}

	/**
	 * The ordered list of tween ids being sampled by the update pass that is
	 * currently running. It starts as the snapshot of the group members at the
	 * beginning of the frame and grows whenever `add()` is called from an
	 * update callback, so tweens added during the frame are sampled in the
	 * same frame. `null` when no update is in progress.
	 */
	private _updateQueue: Array<string> | null = null

	/**
	 * Ids that are already part of the current frame's work list (either the
	 * initial snapshot or appended via `add()`). Used to guarantee that every
	 * tween is sampled at most once per frame, even if it is added (or
	 * re-added) several times while the update is running.
	 */
	private _updateSeen: Record<string, boolean> | null = null

	constructor(...tweens: Tween[]) {
		this.add(...tweens)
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

			const tweenId = String(tween.getId())
			this._tweens[tweenId] = tween

			// If the tween is added while `update()` is iterating the group,
			// append it to the current frame's work list so it is sampled in
			// this frame. The seen guard makes re-adding a tween that is already
			// queued or has already been sampled a no-op, preventing duplicate
			// samples (and an endless update loop) when a callback re-adds a
			// member.
			if (this._updateQueue !== null && this._updateSeen !== null && !this._updateSeen[tweenId]) {
				this._updateSeen[tweenId] = true
				this._updateQueue.push(tweenId)
			}
		}
	}

	remove(...tweens: Tween[]): void {
		for (const tween of tweens) {
			// @ts-expect-error library internal access
			tween._group = undefined

			delete this._tweens[String(tween.getId())]
		}
	}

	/** Return true if all tweens in the group are not paused or playing. */
	allStopped() {
		return this.getAll().every(tween => !tween.isPlaying())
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
		const autoStart = !preserve

		// Take a snapshot of the members present at the start of the frame.
		// This array doubles as the frame's work list: `add()` appends new ids
		// to it while the loop below is running, and the loop reads its length
		// on every iteration, so members added from a callback are sampled in
		// the same frame in a deterministic order (frame-start members first,
		// in key order, then newly added members in the order they were added).
		const tweenIds = Object.keys(this._tweens)

		if (tweenIds.length === 0) return

		// Every id in the initial snapshot is marked as seen up front: it has a
		// fixed slot in the work list and must be updated exactly once.
		const seen: Record<string, boolean> = {}
		for (const tweenId of tweenIds) seen[tweenId] = true

		this._updateQueue = tweenIds
		this._updateSeen = seen

		try {
			for (let i = 0; i < tweenIds.length; i++) {
				const tweenId = tweenIds[i]

				// Resolve the tween live instead of holding the snapshot
				// reference: an earlier callback in this same frame may have
				// removed this tween (or cleared the whole group). In that case
				// the id is no longer a member and must be skipped, so removed
				// tweens are neither sampled again nor resurrected at the end
				// of the frame.
				const tween = this._tweens[tweenId]
				if (tween === undefined) continue

				if (tween.update(time, autoStart) === false && !preserve) this.remove(tween)
			}
		} finally {
			// Always release the frame state, even if a callback threw, so a
			// later update starts from a clean slate.
			this._updateQueue = null
			this._updateSeen = null
		}
	}
}
