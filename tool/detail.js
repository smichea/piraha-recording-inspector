// Canvas drawing for the detail view: a window of a few seconds with the
// phoneme scores, the word candidates and the periodicity candidates. Times
// are in seconds.

import { FRAME_S, clock, prepare } from "./draw.js";

/** Seconds between two rows of phoneme scores. */
export const STEP_S = 0.02;
/** The time the first row is centred on, for the small model. A reader file says its own (`first_row_s`). */
export const FIRST_S = 0.0125;
let firstS = FIRST_S;

/** Say where the first row of the scores on screen is centred; anything but a number means the small model's. */
export function setFirstRow(seconds) {
  firstS = typeof seconds === "number" && Number.isFinite(seconds) ? seconds : FIRST_S;
}

/** The time a row of scores is centred on. */
export function rowTime(row) {
  return firstS + row * STEP_S;
}

/** The scores of a row: "nothing new", then the eleven phonemes. */
export const OUTPUTS = ["_", "p", "t", "k", "ʔ", "b", "g", "s", "h", "a", "i", "o"];

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** The row of scores nearest to a time. */
export function rowAt(seconds) {
  return Math.max(0, Math.round((seconds - firstS) / STEP_S));
}

/** Lowest and highest sample per pixel column over all channels, for the window. */
export function drawDetailEnvelope(canvas, { envelope, channels, frames, peak, start, span }, colors) {
  const { context, width, height } = prepare(canvas, colors.plot);
  const middle = height / 2;
  const scale = (height / 2 - 2) / peak;
  const framesPerPixel = span / FRAME_S / width;
  const offset = start / FRAME_S;
  context.fillStyle = colors.line;
  context.fillRect(0, Math.round(middle), width, 1);
  context.fillStyle = colors.wave;
  for (let x = 0; x < width; x++) {
    const first = Math.floor(offset + x * framesPerPixel);
    if (first >= frames) break;
    const end = Math.min(frames, Math.max(first + 1, Math.ceil(offset + (x + 1) * framesPerPixel)));
    let low = 32767;
    let high = -32768;
    for (let at = 2 * first * channels; at < 2 * end * channels; at += 2) {
      if (envelope[at] < low) low = envelope[at];
      if (envelope[at + 1] > high) high = envelope[at + 1];
    }
    context.fillRect(x, middle - high * scale, 1, Math.max(1, (high - low) * scale));
  }
}

/** One lane per phoneme; the darker a cell, the higher the phoneme's score in that 20 ms. */
export function drawScores(canvas, { scores, start, span }, colors) {
  const { context, width, height } = prepare(canvas, colors.plot);
  const lanes = OUTPUTS.length - 1;
  const lane = height / lanes;
  const rows = scores.length / OUTPUTS.length;
  const cell = (STEP_S / span) * width;
  context.fillStyle = colors.line;
  for (let index = 1; index < lanes; index++) context.fillRect(0, Math.round(index * lane), width, 1);
  context.fillStyle = colors.ink;
  const first = Math.max(0, rowAt(start) - 1);
  const last = Math.min(rows - 1, rowAt(start + span) + 1);
  for (let row = first; row <= last; row++) {
    const x = ((rowTime(row) - STEP_S / 2 - start) / span) * width;
    for (let phoneme = 1; phoneme <= lanes; phoneme++) {
      const score = scores[row * OUTPUTS.length + phoneme];
      if (score < 8) continue; // under 3 %
      context.globalAlpha = score / 255;
      context.fillRect(x, (phoneme - 1) * lane + 1, Math.max(1, cell), lane - 1);
    }
  }
  context.globalAlpha = 1;
}

/**
 * The phoneme candidates as letters at their times; the fainter, the less
 * sure. Where letters would overlap, the later one becomes a tick mark.
 */
export function drawLetters(canvas, { letters, start, span }, colors) {
  const { context, width, height, ratio } = prepare(canvas, colors.plot);
  context.font = `600 ${15 * ratio}px ${FONT}`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = colors.ink;
  let free = -Infinity; // first x not covered by the last letter drawn
  for (const { time, phoneme, probability } of letters) {
    if (time < start - 0.1) continue;
    if (time > start + span + 0.1) break;
    const x = ((time - start) / span) * width;
    context.globalAlpha = 0.25 + 0.75 * probability;
    const half = context.measureText(phoneme).width / 2 + ratio;
    if (x - half >= free) {
      context.fillText(phoneme, x, height / 2);
      free = x + half;
    } else {
      context.fillRect(Math.round(x), height - 5 * ratio, ratio, 5 * ratio);
    }
  }
  context.globalAlpha = 1;
}

/**
 * Stretches as boxes with a title and a line under it. `items` are in order
 * of time: { start, end, title, subtitle, active, mark, item }. `mark` is a
 * person's verdict ("right", "wrong", "unsure") or nothing; it is shown by a
 * sign in the box's corner and by the box's top edge (solid, dashed,
 * dotted), not by colour. Returns the boxes in CSS pixels, for clicks.
 */
function drawBoxes(canvas, { items, start, span }, colors) {
  const { context, width, height, ratio } = prepare(canvas, colors.plot);
  const boxes = [];
  const pad = 4 * ratio;
  const signs = { right: "✓", wrong: "✗", unsure: "?" };
  context.textBaseline = "middle";
  for (const { start: from, end: to, title, subtitle, active, mark, item } of items) {
    if (to < start) continue;
    if (from > start + span) break;
    const x0 = ((from - start) / span) * width;
    const x1 = ((to - start) / span) * width;
    const top = 3 * ratio;
    const tall = height - 6 * ratio;
    context.globalAlpha = active ? 0.3 : 0.14;
    context.fillStyle = colors.accent;
    context.fillRect(x0, top, x1 - x0, tall);
    context.globalAlpha = 1;
    if (mark === "wrong" || mark === "unsure") {
      const dash = (mark === "wrong" ? 5 : 2) * ratio;
      for (let x = x0; x < x1; x += 2 * dash) context.fillRect(x, top, Math.min(dash, x1 - x), 2 * ratio);
    } else {
      context.fillRect(x0, top, x1 - x0, 2 * ratio);
    }
    context.fillRect(x0, top, ratio, tall);
    context.fillRect(x1 - ratio, top, ratio, tall);
    boxes.push({ left: x0 / ratio, right: x1 / ratio, item });

    const sign = signs[mark];
    const room = x1 - x0 - 2 * pad - (sign ? 12 * ratio : 0);
    if (sign && x1 - x0 >= 14 * ratio) {
      context.fillStyle = colors.ink;
      context.font = `700 ${12 * ratio}px ${FONT}`;
      context.textAlign = "right";
      context.fillText(sign, x1 - pad, top + tall * 0.34);
    }
    if (room < 12 * ratio) continue;
    context.save();
    context.beginPath();
    context.rect(x0 + pad, top, room, tall);
    context.clip();
    context.textAlign = "left";
    context.fillStyle = colors.ink;
    context.font = `600 ${13 * ratio}px ${FONT}`;
    context.fillText(title, x0 + pad, top + tall * 0.34);
    context.fillStyle = colors.muted;
    context.font = `${11 * ratio}px ${FONT}`;
    context.fillText(subtitle, x0 + pad, top + tall * 0.74);
    context.restore();
  }
  return boxes;
}

/**
 * The word candidates as boxes from their first to their last phoneme, with
 * the entry's phonemes and gloss. `verdict(word)` gives a person's verdict
 * on a candidate, if any. Returns the boxes in CSS pixels, for clicks.
 */
export function drawWords(canvas, { words, start, span, active, verdict = () => null }, colors) {
  // A phoneme is heard a little before and after the row where it scores.
  const items = words.map((word) => ({
    start: word.start - 0.04, end: word.end + 0.06, title: word.phonemes, subtitle: word.gloss, active: word === active, mark: verdict(word), item: word,
  }));
  return drawBoxes(canvas, { items, start, span }, colors).map(({ left, right, item }) => ({ left, right, word: item }));
}

/** Proposals offered for review, with the entry as the list writes it and the person's verdict. `active` is an id or null. */
export function drawProposals(canvas, { proposals, verdict, active, start, span }, colors) {
  const items = proposals.map((proposal) => ({
    start: proposal.start_s, end: proposal.end_s, title: proposal.text, subtitle: proposal.written || proposal.gloss,
    active: proposal.id === active, mark: verdict(proposal.id), item: proposal.id,
  }));
  return drawBoxes(canvas, { items, start, span }, colors).map(({ left, right, item }) => ({ left, right, id: item }));
}

/** The transcribed stretches of an annotation document, with their translation. `chosen` is an index or -1. */
export function drawIntervals(canvas, { intervals, chosen, start, span }, colors) {
  const items = intervals.map((interval, index) => ({
    start: interval.start_s, end: interval.end_s, title: interval.text, subtitle: interval.translation, active: index === chosen, mark: null, item: index,
  }));
  return drawBoxes(canvas, { items, start, span }, colors).map(({ left, right, item }) => ({ left, right, index: item }));
}

// ------------------------------------------------- periodicity candidates
//
// `pitch` holds one value per 20 ms step: the candidate in hertz, or NaN.
// Step i was measured on the 54.25 ms that start at i * 20 ms; f0.tsv gives
// the middle of that stretch, and so does this lane. A mark covers the 20 ms
// around that middle.

/** Seconds from the start of a 20 ms step to the middle of the stretch its candidate was measured on. */
export const PITCH_CENTRE_S = 0.027125;

// The scale: logarithmic and the same for every recording and every window.
// A candidate is 8000 Hz over a whole number of samples; the scale runs half
// a sample beyond the search bounds of 16 and 114 samples (500 and 70 Hz).
export const PITCH_LOW_HZ = 8000 / 114.5;
export const PITCH_HIGH_HZ = 8000 / 15.5;
/** Lines of the scale: every two semitones from 100 Hz; every sixth is an octave and labelled. */
const PITCH_GRID = Array.from({ length: 17 }, (_, index) => ({
  hertz: 100 * 2 ** ((index - 3) / 6),
  octave: (index - 3) % 6 === 0,
}));

/** The 20 ms step whose mark covers a time. */
export function pitchStepAt(seconds) {
  return Math.floor((seconds - PITCH_CENTRE_S + FRAME_S / 2) / FRAME_S);
}

/**
 * Where the lane puts things, in canvas pixels. `x(seconds)` and `y(hertz)`
 * are not rounded; `mark(step, hertz)` is the rectangle of one candidate.
 * The check of the page (check.mjs) computes the same rectangles.
 */
export function pitchLayout({ width, height, ratio, start, span }) {
  const strip = Math.round(3 * ratio); // the activity strip along the top
  const top = strip + Math.round(5 * ratio);
  const bottom = height - Math.round(4 * ratio);
  const thick = Math.max(2, Math.round(2 * ratio));
  const least = Math.max(2, Math.round(2 * ratio)); // a mark is never narrower
  const x = (seconds) => ((seconds - start) / span) * width;
  const y = (hertz) => top + ((bottom - top) * Math.log(PITCH_HIGH_HZ / hertz)) / Math.log(PITCH_HIGH_HZ / PITCH_LOW_HZ);
  const edge = (step) => Math.round(x(step * FRAME_S + PITCH_CENTRE_S - FRAME_S / 2));
  const mark = (step, hertz) => {
    const left = edge(step);
    return { left, top: Math.round(y(hertz) - thick / 2), wide: Math.max(least, edge(step + 1) - left), thick };
  };
  return { strip, thick, x, y, edge, mark };
}

/**
 * The periodicity candidates of the window: one unjoined mark per candidate,
 * and along the top a strip over the steps inside activity spans, the only
 * ones where a candidate is kept. `activity` holds [first, after last) pairs
 * of steps. Returns the number of marks drawn.
 */
export function drawPitch(canvas, { pitch, activity, start, span }, colors) {
  const { context, width, height, ratio } = prepare(canvas, colors.plot);
  const layout = pitchLayout({ width, height, ratio, start, span });

  // The scale first, so that no line or label covers a mark.
  context.font = `${11 * ratio}px ${FONT}`;
  context.textAlign = "left";
  context.textBaseline = "bottom";
  for (const { hertz, octave } of PITCH_GRID) {
    const y = Math.round(layout.y(hertz));
    context.fillStyle = octave ? colors.muted : colors.line;
    context.globalAlpha = octave ? 0.55 : 1;
    context.fillRect(0, y, width, 1);
    if (octave) {
      context.globalAlpha = 1;
      context.fillText(`${Math.round(hertz)} Hz`, 6 * ratio, y - ratio);
    }
  }
  context.globalAlpha = 1;

  context.fillStyle = colors.activity;
  for (let index = 0; index < activity.length; index += 2) {
    const left = Math.max(0, layout.edge(activity[index]));
    const right = Math.min(width, layout.edge(activity[index + 1]));
    if (right > left) context.fillRect(left, 0, right - left, layout.strip);
  }

  context.fillStyle = colors.ink;
  const first = Math.max(0, pitchStepAt(start) - 1);
  const last = Math.min(pitch.length - 1, pitchStepAt(start + span) + 1);
  let marks = 0;
  for (let step = first; step <= last; step++) {
    const hertz = pitch[step];
    if (!Number.isFinite(hertz)) continue;
    const { left, top, wide, thick } = layout.mark(step, hertz);
    context.fillRect(left, top, wide, thick);
    marks += 1;
  }
  return marks;
}

/** Tick marks and times for the window. */
export function drawDetailAxis(canvas, { start, span }, colors) {
  const { context, width, height, ratio } = prepare(canvas, colors.plot);
  const steps = [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60];
  const wanted = Math.max(2, Math.floor(width / ratio / 80));
  const step = steps.find((candidate) => span / candidate <= wanted) ?? 60;
  context.fillStyle = colors.muted;
  context.font = `${11 * ratio}px ${FONT}`;
  context.textBaseline = "middle";
  for (let index = Math.ceil(start / step); index * step <= start + span; index++) {
    const x = Math.round(((index * step - start) / span) * width);
    context.fillRect(x, 0, ratio, 5 * ratio);
    const label = clock(index * step, step);
    if (x + 4 * ratio + context.measureText(label).width < width) {
      context.fillText(label, x + 4 * ratio, height / 2 + 2 * ratio);
    }
  }
}
