// The review queue: items offered one by one for a verdict.
//
// No page code here, so that Node can test it. An item is anything with a
// `key` (unique in the queue), a `start` and an `end` in seconds; the queue
// asks `verdictOf(item)` whether an item is judged. The page (annotate.js)
// plays the current item, takes the verdict and calls `advance()`.

export function createQueue({ items, verdictOf, unjudgedOnly = true }) {
  const state = { items: [...items], position: -1, unjudgedOnly, visited: [] };

  const judged = (item) => verdictOf(item) !== null;
  const eligible = (index) => !state.unjudgedOnly || !judged(state.items[index]);

  /** The next eligible index after `from`, or -1. */
  function nextFrom(from) {
    for (let index = from + 1; index < state.items.length; index++) if (eligible(index)) return index;
    return -1;
  }

  return {
    /** The item being reviewed, or null when the review has not started or is over. */
    current: () => (state.position >= 0 ? state.items[state.position] : null),

    /** Start from the first eligible item. Returns it, or null when there is none. */
    start() {
      state.visited = [];
      state.position = nextFrom(-1);
      return this.current();
    },

    /** Go to the next eligible item (after a verdict, or to skip). Returns it, or null at the end. */
    advance() {
      if (state.position < 0) return null;
      state.visited.push(state.position);
      state.position = nextFrom(state.position);
      return this.current();
    },

    /** Go back to the item reviewed before this one, eligible or not now. Returns it, or the current one at the start. */
    back() {
      if (state.visited.length === 0) return this.current();
      state.position = state.visited.pop();
      return this.current();
    },

    /** End the review. */
    stop() {
      state.position = -1;
      state.visited = [];
    },

    /**
     * Replace the items (the slider moved, a file was opened), keeping the
     * current item if it is still there; otherwise the next one in time.
     */
    replace(items) {
      const current = this.current();
      state.items = [...items];
      state.visited = state.visited.filter((index) => index < state.items.length);
      if (current === null) return;
      const same = state.items.findIndex((item) => item.key === current.key);
      if (same >= 0) {
        state.position = same;
        return;
      }
      const later = state.items.findIndex((item, index) => item.start >= current.start && eligible(index));
      state.position = later;
    },

    setUnjudgedOnly(value) {
      state.unjudgedOnly = Boolean(value);
    },

    /** Counts for the line under the review controls. */
    counts() {
      const out = { total: state.items.length, right: 0, wrong: 0, unsure: 0, left: 0, number: 0 };
      state.items.forEach((item, index) => {
        const verdict = verdictOf(item);
        if (verdict) out[verdict] += 1;
        else out.left += 1;
        if (index === state.position) out.number = index + 1;
      });
      return out;
    },
  };
}
