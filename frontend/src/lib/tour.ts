import { useSyncExternalStore } from 'react';

/**
 * Guard Buddy's tour. He travels to each destination, rings it and says what it is for.
 * It never starts on its own: something has to ask for it.
 */
export interface Stop {
  id: string;
  /** Where Buddy takes the user before pointing. */
  route: string;
  /** The thing he points at, as a CSS selector. */
  target: string;
  title: string;
  text: string;
}

/** The whole tour, as data. Adding a stop is a line here. */
export const STOPS: Stop[] = [
  {
    id: 'home',
    route: '/',
    target: 'a[href="/"]',
    title: 'Home',
    text: 'Your morning glance. How many trucks are rolling, who is the most tired driver right now, and anything still waiting for a person.'
  },
  {
    id: 'live',
    route: '/tracking',
    target: 'a[href="/tracking"]',
    title: 'Live',
    text: 'Every vehicle on one map, moving as it moves. Open a driver here to watch alertness while they drive, and to hear a warning the moment one is worth making.'
  },
  {
    id: 'incidents',
    route: '/incidents',
    target: 'a[href="/incidents"]',
    title: 'Incidents',
    text: 'Everything that needed attention, newest first. Mark one as seen so the rest of the team knows somebody has it.'
  },
  {
    id: 'trips',
    route: '/trips',
    target: 'a[href="/trips"]',
    title: 'Trips',
    text: 'Journeys that have finished, with what happened on each. This is where you export a report when somebody asks for the month.'
  },
  {
    id: 'check',
    route: '/check',
    target: 'a[href="/check"]',
    title: 'Vehicle check',
    text: 'The health of each truck, learned from real maintenance records, with the reasons behind every score. It advises you. It never replaces an inspection.'
  },
  {
    id: 'drivers',
    route: '/drivers',
    target: 'a[href="/drivers"]',
    title: 'Drivers',
    text: 'Your people and how their week has gone. A fit check before a long run tells you whether someone is in shape for it.'
  },
  {
    id: 'buddy',
    route: '/copilot',
    target: 'a[href="/copilot"]',
    title: 'Ask Buddy',
    text: 'Me, with room to talk. Ask about the fleet in Hindi or English, by voice or typing, and I answer from your own records and say where I got it.'
  }
];

interface State {
  active: boolean;
  index: number;
  /** Where Buddy should stand, in viewport pixels, while a stop is showing. */
  buddyAt: { x: number; y: number } | null;
}

let state: State = { active: false, index: 0, buddyAt: null };
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; for (const l of listeners) l(); };

/**
 * The thing a stop points at. A nav link appears more than once in the markup - the desktop
 * sidebar and the phone menu hold their own copy - so take the one that is actually on screen,
 * not simply the first in the document.
 */
export const targetOf = (stop: Stop): Element | null => {
  for (const el of document.querySelectorAll(stop.target)) {
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    // A closed drawer is slid off the side of the window and still has a size, so check where
    // it sits. Only sideways: a target below the fold is fine, because we scroll down to it.
    const middle = r.x + r.width / 2;
    if (middle < 0 || middle > window.innerWidth) continue;
    return el;
  }
  return null;
};

/** The next stop from `from` in direction `dir` that can be pointed at, or -1 when there is none. */
export const resolveStop = (from: number, dir: 1 | -1): number => {
  for (let i = from; i >= 0 && i < STOPS.length; i += dir) if (targetOf(STOPS[i])) return i;
  return -1;
};

export const useTour = () => useSyncExternalStore(subscribe, () => state);
export const tourActive = () => state.active;

export const startTour = () => {
  const first = resolveStop(0, 1);
  if (first < 0) { set({ active: false, buddyAt: null }); return; } // nothing to point at
  set({ active: true, index: first, buddyAt: null });
};
export const endTour = () => set({ active: false, buddyAt: null });
export const nextStop = () => {
  const next = resolveStop(state.index + 1, 1);
  if (next < 0) endTour(); else set({ index: next, buddyAt: null });
};
export const backStop = () => {
  const back = resolveStop(state.index - 1, -1);
  if (back >= 0) set({ index: back, buddyAt: null });
};
export const setBuddyAt = (at: { x: number; y: number } | null) => set({ buddyAt: at });

/** Has this browser already been shown around? */
const TAKEN = 'fleetguard.tour.taken';
export const tourTaken = () => { try { return localStorage.getItem(TAKEN) === 'yes'; } catch { return false; } };
export const markTourTaken = () => { try { localStorage.setItem(TAKEN, 'yes'); } catch { /* a full quota is not worth an error */ } };

if (import.meta.env.DEV) {
  const w = window as unknown as Record<string, unknown>;
  w.__tourStops = STOPS;
  w.__startTour = startTour;
  w.__endTour = endTour;
  w.__tourActive = tourActive;
  w.__tourState = () => state;
}
