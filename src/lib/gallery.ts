export type Work = {
  id: string;
  at: number;
  src: string;
};

const KEY = "jpmm.works.v1";
const MAX = 12;

function read(): Work[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is Work =>
        !!item &&
        typeof item === "object" &&
        typeof (item as Work).id === "string" &&
        typeof (item as Work).src === "string" &&
        typeof (item as Work).at === "number",
    );
  } catch {
    return [];
  }
}

function write(works: Work[]): Work[] {
  const next = works.slice(0, MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
    return next;
  } catch {
    const trimmed = next.slice();
    while (trimmed.length > 1) {
      trimmed.pop();
      try {
        localStorage.setItem(KEY, JSON.stringify(trimmed));
        return trimmed;
      } catch {
        /* keep dropping the oldest */
      }
    }
    return read();
  }
}

export function loadWorks(): Work[] {
  return read();
}

export function saveWork(src: string): Work[] {
  const work: Work = {
    id: crypto.randomUUID(),
    at: Date.now(),
    src,
  };
  return write([work, ...read()]);
}

export function deleteWork(id: string): Work[] {
  return write(read().filter((work) => work.id !== id));
}
