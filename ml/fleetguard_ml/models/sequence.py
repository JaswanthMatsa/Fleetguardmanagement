"""
The two models that see a sequence: a GRU and a temporal convolutional network, written in JAX so they train on a
plain processor in seconds and need no GPU.

They are given the same decisions as the other models, but as a short strip of consecutive decision rows rather than
one row, so they can learn how a driver is changing rather than only where they are.
"""
from __future__ import annotations

import numpy as np

STEPS = 12  # decision rows in one strip: 12 x 5 s = one minute of history


def strips(x: np.ndarray, driver: np.ndarray, trip: np.ndarray, steps: int = STEPS) -> np.ndarray:
    """For every row, the `steps` rows ending at it, from the same trip. Short histories repeat the first row."""
    out = np.repeat(x[:, None, :], steps, axis=1)
    key = driver.astype(np.int64) * 1000 + trip
    for back in range(1, steps):
        shifted = np.roll(np.arange(len(x)), back)
        same = np.roll(key, back) == key
        same[:back] = False
        out[same, steps - 1 - back] = x[shifted[same]]
    return out


def _init(key, shapes):
    import jax
    keys = jax.random.split(key, len(shapes))
    return [jax.random.normal(k, s) * np.sqrt(2.0 / s[0]) for k, s in zip(keys, shapes)]


class _Net:
    """Shared training loop: Adam, early stopping on a validation slice, class weights for rare events."""
    grid: list = [{}]

    def __init__(self, width=48, steps_epochs=45, lr=3e-3, seed=0):
        self.width, self.epochs, self.lr, self.seed = width, steps_epochs, lr, seed

    def fit(self, x, y, weight=None, driver=None, trip=None):
        import jax, jax.numpy as jnp, optax
        self._x, self._driver, self._trip = x, driver, trip
        self.middle, self.scale = np.nanmedian(x, axis=0), np.nanstd(x, axis=0) + 1e-9
        s = strips(x, driver, trip)
        xs = ((np.where(np.isnan(s), self.middle, s) - self.middle) / self.scale).astype(np.float32)
        del s
        ys = y.astype(np.float32)
        cut = int(len(xs) * 0.85)
        pos = max(ys[:cut].mean(), 1e-4)
        params = self.start(jax.random.key(self.seed), xs.shape[-1])
        opt = optax.adam(self.lr)
        state = opt.init(params)

        def loss(p, xb, yb):
            logit = self.forward(p, xb)
            w = jnp.where(yb > 0, 0.5 / pos, 0.5 / (1 - pos))
            return jnp.mean(optax.sigmoid_binary_cross_entropy(logit, yb) * w)

        @jax.jit
        def step(p, s, xb, yb):
            g = jax.grad(loss)(p, xb, yb)
            upd, s = opt.update(g, s)
            return optax.apply_updates(p, upd), s
        score = jax.jit(lambda p, xb: loss(p, xb, ys[cut:]))

        rng, best, patience = np.random.default_rng(self.seed), (np.inf, params), 0
        for epoch in range(self.epochs):
            order = rng.permutation(cut)
            for i in range(0, cut, 512):
                b = order[i:i + 512]
                params, state = step(params, state, xs[b], ys[b])
            v = float(score(params, xs[cut:]))
            if v < best[0] - 1e-4:
                best, patience = (v, jax.tree.map(np.array, params)), 0
            elif (patience := patience + 1) >= 6:
                break
        self.params = best[1]
        return self

    def predict(self, x, driver=None, trip=None, chunk=20000):
        """In chunks: one strip holds `STEPS` copies of a row, so a whole test set at once would not fit."""
        import jax
        d = driver if driver is not None else self._driver
        t = trip if trip is not None else self._trip
        out = np.empty(len(x))
        for i in range(0, len(x), chunk):
            end = min(i + chunk, len(x))
            s = strips(x[i:end], d[i:end], t[i:end])
            s = ((np.where(np.isnan(s), self.middle, s) - self.middle) / self.scale).astype(np.float32)
            out[i:end] = np.asarray(jax.nn.sigmoid(self.forward(self.params, s)))
        return out


class GRU(_Net):
    """A gated recurrent unit: it carries a memory forward and decides at the end of the strip."""
    grid = [{"width": 32, "lr": 3e-3}, {"width": 64, "lr": 1e-2}]

    def start(self, key, n):
        w = self.width
        return _init(key, [(n + w, 3 * w), (3 * w,), (w, 1), (1,)])

    @staticmethod
    def forward(p, x):
        import jax
        import jax.numpy as jnp
        wx, b, out, ob = p
        w = out.shape[0]
        h = jnp.zeros((x.shape[0], w))
        for t in range(x.shape[1]):
            gates = jnp.concatenate([x[:, t], h], 1) @ wx + b
            r, z, n = jnp.split(gates, 3, axis=1)
            r, z = jax.nn.sigmoid(r), jax.nn.sigmoid(z)
            h = (1 - z) * jnp.tanh(n * r + (1 - r) * h) + z * h
        return (h @ out + ob).ravel()


class TCN(_Net):
    """Dilated causal convolutions: each layer looks twice as far back, so the whole strip is covered in three."""
    grid = [{"width": 32, "lr": 3e-3}, {"width": 64, "lr": 1e-2}]

    def start(self, key, n):
        w = self.width
        return _init(key, [(3, n, w), (w,), (3, w, w), (w,), (3, w, w), (w,), (w, 1), (1,)])

    @staticmethod
    def forward(p, x):
        import jax
        import jax.numpy as jnp
        h = x
        for layer, dilation in enumerate((1, 2, 4)):
            k, b = p[layer * 2], p[layer * 2 + 1]
            pad = jnp.pad(h, ((0, 0), (2 * dilation, 0), (0, 0)))
            h = jax.nn.relu(sum(pad[:, i * dilation:i * dilation + h.shape[1]] @ k[i] for i in range(3)) + b)
        return (h[:, -1] @ p[6] + p[7]).ravel()
