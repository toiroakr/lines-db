import { createContext, useContext, type ReactNode } from 'react';
import { formatHash, parseHash, schemaOpenedInApp, schemaTrailOf } from './hash.js';

/** What the studio shows of where it is: the table in the grid and the schema open over it, if any */
export interface Place {
  table: string;
  schema: string | null;
}

/** The state of the place the studio is at, besides the place itself */
export interface PlaceState extends Place {
  /** The schemas opened before the one shown */
  trail: string[];
  /** Whether the studio pushed the entry to open a schema, so that closing it can go back to where it began */
  inApp: boolean;
}

/**
 * Where the studio keeps its place and how it moves back through it. The page of its own uses the address bar; inside a
 * host's page it keeps the place to itself, so as not to take the host's hash and history
 */
export interface Navigation {
  read(): PlaceState;
  /** Move to a new place that Back returns from */
  push(place: Place, state: { trail: string[]; inApp: boolean }): void;
  /** Rewrite the place in the current entry */
  replace(place: Place): void;
  /** Go back `steps` places, and tell the subscribers once there */
  back(steps: number): void;
  /** A link to the place, for a browser to open in another tab, or none when the place has no address */
  hrefOf(place: Place): string | undefined;
  /** Told when the place changed other than by `push` and `replace`; returns how to stop */
  subscribe(listener: () => void): () => void;
}

export const hashNavigation: Navigation = {
  read: () => ({
    ...parseHash(location.hash),
    trail: schemaTrailOf(history.state),
    inApp: schemaOpenedInApp(history.state),
  }),
  push: (place, { trail, inApp }) =>
    history.pushState({ schemaTrail: trail, schemaInApp: inApp }, '', formatHash(place.table, place.schema)),
  replace: (place) => history.replaceState(null, '', formatHash(place.table, place.schema)),
  back: (steps) => history.go(-steps),
  hrefOf: (place) => formatHash(place.table, place.schema),
  subscribe: (listener) => {
    // Also popstate: going back across entries with one address, as a circular foreign key leaves, fires only that
    window.addEventListener('hashchange', listener);
    window.addEventListener('popstate', listener);
    return () => {
      window.removeEventListener('hashchange', listener);
      window.removeEventListener('popstate', listener);
    };
  },
};

export function createMemoryNavigation(initial: Place = { table: '', schema: null }): Navigation {
  type Entry = PlaceState;
  let entries: Entry[] = [{ ...initial, trail: [], inApp: false }];
  let index = 0;
  const listeners = new Set<() => void>();
  return {
    read: () => entries[index],
    push: (place, { trail, inApp }) => {
      entries = [...entries.slice(0, index + 1), { ...place, trail, inApp }];
      index = entries.length - 1;
    },
    replace: (place) => {
      entries[index] = { ...place, trail: [], inApp: false };
    },
    back: (steps) => {
      index = Math.max(0, index - steps);
      for (const listener of listeners) listener();
    },
    hrefOf: () => undefined,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const NavigationContext = createContext<Navigation>(hashNavigation);

export function NavigationProvider({ navigation, children }: { navigation: Navigation; children: ReactNode }) {
  return <NavigationContext.Provider value={navigation}>{children}</NavigationContext.Provider>;
}

/** The navigation the page was given; the address bar's when none was */
export const useNavigation = (): Navigation => useContext(NavigationContext);
