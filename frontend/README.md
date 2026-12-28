# FleetGuard frontend

React 19, TypeScript, Vite, Tailwind, Three.js and GSAP. See the [main README](../README.md) for setup and hosting.

- `src/three/`: the clay fleet model and Guard Buddy, built in code and loaded after the page is usable. Low-end devices, data saver and lost graphics contexts get a flat drawing.
- `src/lib/motion.ts`: every animation goes through here and respects reduced motion.
- `src/lib/live.ts`: one socket for the whole app. `src/lib/assistant.ts`: one conversation for the drawer and the Copilot page.
- `src/components/Charts.tsx`: small charts with one set of rules. Colours are checked for colour-blind readers.
