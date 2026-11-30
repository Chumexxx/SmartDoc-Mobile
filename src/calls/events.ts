import type { CallCredentials } from '../api/client';

type L = (c: CallCredentials) => void;
const ls = new Set<L>();
export const callEvents = {
  subscribe(l: L) {
    ls.add(l);
    return () => {
      ls.delete(l);
    };
  },
  open(c: CallCredentials) {
    ls.forEach((l) => l(c));
  },
};
