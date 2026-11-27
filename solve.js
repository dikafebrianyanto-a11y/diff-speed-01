// solve.js — a fast drop-in for makefun-diff 1.0.0.
//
// run(input) answers, for one case's input { old, new }, exactly what
// makefun-diff 1.0.0 returns: make.fun's own patch of the two texts as
// one JSON string.
//
// The script the rules state: the common prefix of lines is kept, then
// the common suffix of the lines left; between them, Myers's greedy
// search from the first lines, which keeps on each diagonal the path
// reaching furthest into the old text and, when a deletion and an
// insertion reach the same point, takes the deletion's, never moves past
// either text's end, and follows every run of lines equal in both as
// far as it goes; the first path to reach both ends is the script.
//
// A text is cut after every \n, the only separator (a \r is part of its
// line), and a last line with no \n is a line too; two lines are equal
// only when they are the same code units, newline or its absence
// included.
//
// The patch: a line `makefun-diff/1 old=N new=M hunks=H deleted=D
// inserted=I`, then each hunk's line `@ os ol ns nl` and one line per
// line it covers, `=` and the line if kept, `-` if deleted, `+` if
// inserted; each run of changes lists its deletions before its
// insertions and shows up to 3 kept lines before and after it, and two
// runs at most 6 kept lines apart share a hunk. A line that ends its
// text with no newline is written with one and followed by a line `%`.
// Identical texts are the first line alone.
//
// Speed: every distinct line is interned once to a small integer, so
// the whole search compares integers in flat Int32Arrays instead of
// re-comparing strings, and the search keeps its state in flat
// Int32Arrays with no per-step allocation. Nothing is cached from one
// case to the next: every call builds its own tables.

/** Cut a text into lines, each keeping its trailing \n, except a last line with none. */
function splitLines(text) {
  const lines = [];
  let start = 0;
  for (;;) {
    const nl = text.indexOf('\n', start);
    if (nl === -1) {
      if (start < text.length) lines.push(text.slice(start));
      break;
    }
    lines.push(text.slice(start, nl + 1));
    start = nl + 1;
  }
  return lines;
}

/** Map every distinct line of both texts to a small integer id, shared so equal lines share an id. */
function internLines(oldLines, newLines) {
  const ids = new Map();
  let next = 0;
  const a = new Int32Array(oldLines.length);
  const b = new Int32Array(newLines.length);
  for (let i = 0; i < oldLines.length; i++) {
    const s = oldLines[i];
    let id = ids.get(s);
    if (id === undefined) {
      id = next++;
      ids.set(s, id);
    }
    a[i] = id;
  }
  for (let i = 0; i < newLines.length; i++) {
    const s = newLines[i];
    let id = ids.get(s);
    if (id === undefined) {
      id = next++;
      ids.set(s, id);
    }
    b[i] = id;
  }
  return [a, b];
}

/**
 * The edit script of the middle region A[a0..a1) against B[b0..b1),
 * as op codes in order: 0 kept, 1 deleted from the old text, 2 inserted
 * from the new text. The greedy forward search stores, for every depth
 * d, the furthest x reached on each diagonal, and the script is read
 * back from those snapshots.
 */
function middleOps(A, B, a0, a1, b0, b1) {
  const n = a1 - a0;
  const m = b1 - b0;
  if (n === 0) {
    const ops = new Array(m);
    for (let i = 0; i < m; i++) ops[i] = 2;
    return ops;
  }
  if (m === 0) {
    const ops = new Array(n);
    for (let i = 0; i < n; i++) ops[i] = 1;
    return ops;
  }
  const maxD = n + m;
  const off = maxD;
  const V = new Int32Array(2 * maxD + 1);
  // Snapshots: depth d holds d + 1 values, for k = -d, -d + 2, ..., d,
  // at flat offset (d * (d + 1)) >> 1. Only these diagonals are read back.
  let traceCap = 1 << 20;
  let trace = new Int32Array(traceCap);
  const traceGet = (d, k) => trace[((d * (d + 1)) >> 1) + ((k + d) >> 1)];
  const ensureTrace = (need) => {
    if (need <= traceCap) return;
    let nc = traceCap;
    while (nc < need) nc <<= 1;
    const grown = new Int32Array(nc);
    grown.set(trace);
    trace = grown;
    traceCap = nc;
  };

  // Depth 0: the snake from the first lines.
  let x = 0;
  while (x < n && x < m && A[a0 + x] === B[b0 + x]) x++;
  V[off] = x;
  trace[0] = x;
  let D = -1;
  let foundK = 0;
  if (x >= n && x >= m) {
    D = 0;
  }
  for (let d = 1; D < 0; d++) {
    if (d > maxD) throw new Error('diff: no script found within n + m edits');
    const base = (d * (d + 1)) >> 1;
    ensureTrace(base + d + 1);
    // Running pointers: V is stepped by 2 per diagonal, the trace by 1.
    let vp = off - d;
    let tp = base;
    // Edge k = -d: insertion only.
    let xx = V[vp + 1];
    let y = xx + d;
    while (xx < n && y < m && A[a0 + xx] === B[b0 + y]) {
      xx++;
      y++;
    }
    V[vp] = xx;
    trace[tp++] = xx;
    if (xx >= n && y >= m) {
      D = d;
      foundK = -d;
      break;
    }
    // Interior diagonals: the furthest of the deletion and the
    // insertion, the deletion's when they reach the same point.
    for (let k = -d + 2; k <= d - 2; k += 2) {
      vp += 2;
      const del = V[vp - 1] + 1;
      const ins = V[vp + 1];
      xx = del >= ins ? del : ins;
      y = xx - k;
      while (xx < n && y < m && A[a0 + xx] === B[b0 + y]) {
        xx++;
        y++;
      }
      V[vp] = xx;
      trace[tp++] = xx;
      if (xx >= n && y >= m) {
        D = d;
        foundK = k;
        break;
      }
    }
    if (D >= 0) break;
    // Edge k = d: deletion only.
    vp += 2;
    xx = V[vp - 1] + 1;
    y = xx - d;
    while (xx < n && y < m && A[a0 + xx] === B[b0 + y]) {
      xx++;
      y++;
    }
    V[vp] = xx;
    trace[tp++] = xx;
    if (xx >= n && y >= m) {
      D = d;
      foundK = d;
    }
  }

  // Read the script back from the snapshots, from the far end.
  const rev = [];
  let cx = n;
  let cy = m;
  for (let d = D; d >= 1; d--) {
    const k = cx - cy;
    let prevK;
    let isDel;
    if (k === -d) {
      prevK = k + 1;
      isDel = false;
    } else if (k === d) {
      prevK = k - 1;
      isDel = true;
    } else {
      const del = traceGet(d - 1, k - 1) + 1;
      const ins = traceGet(d - 1, k + 1);
      if (del >= ins) {
        prevK = k - 1;
        isDel = true;
      } else {
        prevK = k + 1;
        isDel = false;
      }
    }
    const px = traceGet(d - 1, prevK);
    const py = px - prevK;
    const ex = isDel ? px + 1 : px;
    const ey = isDel ? py : py + 1;
    for (let i = cx - ex; i > 0; i--) rev.push(0);
    rev.push(isDel ? 1 : 2);
    cx = px;
    cy = py;
  }
  for (let i = cx; i > 0; i--) rev.push(0);
  rev.reverse();
  return rev;
}

/** The patch text for two texts, from their lines and the op codes. */
function formatPatch(oldLines, newLines, ops) {
  const total = ops.length;
  let deleted = 0;
  let inserted = 0;
  for (let i = 0; i < total; i++) {
    if (ops[i] === 1) deleted++;
    else if (ops[i] === 2) inserted++;
  }
  // Runs of changes, merged while at most 6 kept lines apart.
  const hunks = [];
  let i = 0;
  while (i < total) {
    if (ops[i] === 0) {
      i++;
      continue;
    }
    let start = i;
    let end = i;
    for (;;) {
      while (end < total && ops[end] !== 0) end++;
      let gap = 0;
      while (end + gap < total && ops[end + gap] === 0) gap++;
      if (gap > 6 || end + gap >= total) break;
      end = end + gap;
      while (end < total && ops[end] !== 0) end++;
    }
    const hs = start > 3 ? start - 3 : 0;
    const he = end + 3 < total ? end + 3 : total;
    hunks.push([hs, he]);
    i = end;
  }
  const out = [];
  out.push(`makefun-diff/1 old=${oldLines.length} new=${newLines.length} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`);
  let oi = 0;
  let ni = 0;
  let h = 0;
  // Walk the ops once, emitting each hunk as its range comes up.
  let op = 0;
  const emitLine = (mark, line) => {
    if (line.charCodeAt(line.length - 1) === 10) {
      out.push(mark, line);
    } else {
      out.push(mark, line, '\n%\n');
    }
  };
  while (h < hunks.length) {
    const [hs, he] = hunks[h];
    while (op < hs) {
      if (ops[op] === 0) {
        oi++;
        ni++;
      } else if (ops[op] === 1) {
        oi++;
      } else {
        ni++;
      }
      op++;
    }
    const os = oi + 1;
    const ns = ni + 1;
    let ol = 0;
    let nl = 0;
    for (let j = hs; j < he; j++) {
      if (ops[j] === 0) {
        ol++;
        nl++;
      } else if (ops[j] === 1) {
        ol++;
      } else {
        nl++;
      }
    }
    out.push(`@ ${os} ${ol} ${ns} ${nl}\n`);
    // Each run of changes lists its deletions before its insertions.
    let j = hs;
    while (j < he) {
      if (ops[j] === 0) {
        emitLine('=', oldLines[oi]);
        oi++;
        ni++;
        j++;
        continue;
      }
      let r = j;
      while (r < he && ops[r] !== 0) r++;
      for (let k = j; k < r; k++) {
        if (ops[k] === 1) {
          emitLine('-', oldLines[oi]);
          oi++;
        }
      }
      for (let k = j; k < r; k++) {
        if (ops[k] === 2) {
          emitLine('+', newLines[ni]);
          ni++;
        }
      }
      j = r;
    }
    op = he;
    h++;
  }
  return out.join('');
}

/** makefun-diff 1.0.0's answer for one case's input. */
export function run(input) {
  const oldText = typeof input.old === 'string' ? input.old : String(input.old ?? '');
  const newText = typeof input.new === 'string' ? input.new : String(input.new ?? '');
  const oldLines = splitLines(oldText);
  const newLines = splitLines(newText);
  const [a, b] = internLines(oldLines, newLines);
  const N = a.length;
  const M = b.length;
  let p = 0;
  while (p < N && p < M && a[p] === b[p]) p++;
  let a1 = N;
  let b1 = M;
  while (a1 > p && b1 > p && a[a1 - 1] === b[b1 - 1]) {
    a1--;
    b1--;
  }
  const ops = [];
  for (let i = 0; i < p; i++) ops.push(0);
  const mid = middleOps(a, b, p, a1, p, b1);
  for (let i = 0; i < mid.length; i++) ops.push(mid[i]);
  for (let i = 0; i < N - a1; i++) ops.push(0);
  return formatPatch(oldLines, newLines, ops);
}
