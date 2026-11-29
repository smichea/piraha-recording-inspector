// The annotation document: what a person marks and types about one recording.
//
// It holds transcribed stretches ("intervals"), verdicts on the model's word
// candidates, and "proposals": stretches offered for a verdict that do not
// come from this page's model, such as the words an automatic alignment
// placed (tools/phonemes/review_file.py). A proposal can be judged and its
// times corrected; the times it was placed at are kept. It lives in the page's memory and is kept only by saving
// it as a file; nothing here touches the page, the network or any storage.
//
// Functions change the document they are given and throw an Error whose
// message can be shown as it is.

export const FORMAT = "recording-inspector-annotations/2";
/** Older formats this page still reads. */
export const READS = ["recording-inspector-annotations/1", FORMAT];
export const VERDICTS = ["right", "wrong", "unsure"];
/** The shortest stretch that can be transcribed, in seconds. */
export const SHORTEST_S = 0.02;

const rounded = (seconds) => Math.round(seconds * 1e4) / 1e4;
const text = (value) => String(value ?? "").normalize("NFC").trim();

/** A new, empty document for the recording of a summary. `modelSha` is null without a phoneme model. */
export function create(summary, modelSha = null) {
  const { wav } = summary;
  return {
    format: FORMAT,
    recording: {
      sha256: summary.sha256,
      filename: summary.filename ?? "",
      duration_s: wav.sample_frames / wav.sample_rate,
      sample_rate: wav.sample_rate,
      channels: wav.channels,
    },
    tool: { name: summary.tool.name, version: summary.tool.version },
    model: modelSha ? { sha256: modelSha } : null,
    reviewer: "",
    intervals: [],
    verdicts: [],
    proposals: [],
  };
}

function checked(doc, fields, except = -1) {
  const start = rounded(Number(fields.start_s));
  const end = rounded(Number(fields.end_s));
  if (!Number.isFinite(start) || !Number.isFinite(end)) throw new Error("A stretch needs a start and an end in seconds.");
  if (start < 0 || end > rounded(doc.recording.duration_s) + 1e-9) throw new Error("The stretch must lie inside the recording.");
  if (end - start < SHORTEST_S - 1e-9) throw new Error("The stretch must be at least 0.02 s long.");
  const words = text(fields.text);
  if (words === "") throw new Error("The transcription is empty.");
  doc.intervals.forEach((other, index) => {
    if (index !== except && start < other.end_s - 1e-9 && other.start_s < end - 1e-9) {
      throw new Error(`The stretch overlaps the one from ${other.start_s.toFixed(2)} to ${other.end_s.toFixed(2)} s.`);
    }
  });
  return {
    start_s: start,
    end_s: end,
    text: words,
    translation: text(fields.translation),
    note: text(fields.note),
    from_candidate: Boolean(fields.from_candidate),
  };
}

const sort = (doc) => doc.intervals.sort((a, b) => a.start_s - b.start_s);

/** Add a transcribed stretch. Returns it. */
export function addInterval(doc, fields) {
  const interval = checked(doc, fields);
  doc.intervals.push(interval);
  sort(doc);
  return interval;
}

/** Change the stretch at `index`; fields left out keep their value. Returns the changed stretch. */
export function updateInterval(doc, index, fields) {
  if (!doc.intervals[index]) throw new Error("There is no such stretch.");
  const interval = checked(doc, { ...doc.intervals[index], ...fields }, index);
  doc.intervals[index] = interval;
  sort(doc);
  return interval;
}

export function removeInterval(doc, index) {
  if (!doc.intervals[index]) throw new Error("There is no such stretch.");
  doc.intervals.splice(index, 1);
}

const same = (verdict, candidate) =>
  verdict.on !== "proposal" &&
  verdict.start_s === rounded(candidate.start_s) && verdict.end_s === rounded(candidate.end_s) && verdict.phonemes === candidate.phonemes;

/** The verdict given on a word candidate ({ start_s, end_s, phonemes }), or null. */
export function verdictOf(doc, candidate) {
  return doc.verdicts.find((verdict) => same(verdict, candidate))?.verdict ?? null;
}

/** Give, change or (with null) withdraw the verdict on a word candidate ({ start_s, end_s, phonemes, fit }). */
export function setVerdict(doc, candidate, verdict) {
  if (verdict !== null && !VERDICTS.includes(verdict)) throw new Error("A verdict is right, wrong or unsure.");
  doc.verdicts = doc.verdicts.filter((other) => !same(other, candidate));
  if (verdict !== null) {
    doc.verdicts.push({
      on: "candidate",
      start_s: rounded(candidate.start_s),
      end_s: rounded(candidate.end_s),
      phonemes: candidate.phonemes,
      fit: Number(candidate.fit),
      verdict,
    });
    sortVerdicts(doc);
  }
}

function sortVerdicts(doc) {
  const key = (verdict) => (verdict.on === "proposal" ? [1, proposalIndex(doc, verdict.id), 0] : [0, verdict.start_s, verdict.end_s]);
  doc.verdicts.sort((a, b) => {
    const [x, y] = [key(a), key(b)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
}

// ------------------------------------------------------------- proposals

const proposalIndex = (doc, id) => doc.proposals.findIndex((proposal) => proposal.id === id);

/** Add a proposal: { id, start_s, end_s, text, gloss?, list?, entry?, written?, source?, context? }. */
export function addProposal(doc, fields) {
  const id = String(fields.id ?? "");
  if (id === "" || proposalIndex(doc, id) >= 0) throw new Error("A proposal needs an identifier of its own.");
  const start = rounded(Number(fields.start_s));
  const end = rounded(Number(fields.end_s));
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end > rounded(doc.recording.duration_s) + 1e-9 || end - start < SHORTEST_S - 1e-9) {
    throw new Error(`Proposal ${id}: its stretch must lie inside the recording and last at least 0.02 s.`);
  }
  const proposal = {
    id,
    start_s: start,
    end_s: end,
    text: text(fields.text),
    gloss: text(fields.gloss),
    list: fields.list ?? null,
    entry: fields.entry ?? null,
    written: text(fields.written),
    source: text(fields.source),
    context: Array.isArray(fields.context) ? fields.context.map((item) => ({ entry: item.entry ?? null, written: text(item.written), gloss: text(item.gloss) })) : [],
  };
  if (fields.placed_start_s !== undefined) {
    proposal.placed_start_s = rounded(Number(fields.placed_start_s));
    proposal.placed_end_s = rounded(Number(fields.placed_end_s));
  }
  doc.proposals.push(proposal);
  doc.proposals.sort((a, b) => a.start_s - b.start_s || a.end_s - b.end_s);
  return proposal;
}

/** Correct a proposal's times. The times it was proposed at are kept as placed_start_s and placed_end_s. */
export function correctProposal(doc, id, start_s, end_s) {
  const proposal = doc.proposals[proposalIndex(doc, id)];
  if (!proposal) throw new Error("There is no such proposal.");
  const start = rounded(Number(start_s));
  const end = rounded(Number(end_s));
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end > rounded(doc.recording.duration_s) + 1e-9 || end - start < SHORTEST_S - 1e-9) {
    throw new Error("The stretch must lie inside the recording and last at least 0.02 s.");
  }
  if (proposal.placed_start_s === undefined) {
    proposal.placed_start_s = proposal.start_s;
    proposal.placed_end_s = proposal.end_s;
  }
  proposal.start_s = start;
  proposal.end_s = end;
  doc.proposals.sort((a, b) => a.start_s - b.start_s || a.end_s - b.end_s);
  sortVerdicts(doc);
}

/** The verdict given on a proposal, or null. */
export function proposalVerdict(doc, id) {
  return doc.verdicts.find((verdict) => verdict.on === "proposal" && verdict.id === id)?.verdict ?? null;
}

/** Give, change or (with null) withdraw the verdict on a proposal. */
export function setProposalVerdict(doc, id, verdict) {
  if (verdict !== null && !VERDICTS.includes(verdict)) throw new Error("A verdict is right, wrong or unsure.");
  if (proposalIndex(doc, id) < 0) throw new Error("There is no such proposal.");
  doc.verdicts = doc.verdicts.filter((other) => !(other.on === "proposal" && other.id === id));
  if (verdict !== null) {
    doc.verdicts.push({ on: "proposal", id, verdict });
    sortVerdicts(doc);
  }
}

/** The verdicts that belong to none of the given candidates: given for the candidates of another model. */
export function strayVerdicts(doc, candidates) {
  return doc.verdicts.filter((verdict) => verdict.on !== "proposal" && !candidates.some((candidate) => same(verdict, candidate)));
}

/** The document as the text of an annotation file. The same document always gives the same text. */
export function serialise(doc) {
  const ordered = {
    format: doc.format,
    recording: {
      sha256: doc.recording.sha256,
      filename: doc.recording.filename,
      duration_s: doc.recording.duration_s,
      sample_rate: doc.recording.sample_rate,
      channels: doc.recording.channels,
    },
    tool: { name: doc.tool.name, version: doc.tool.version },
    model: doc.model ? { sha256: doc.model.sha256 } : null,
    reviewer: doc.reviewer ?? "",
    intervals: doc.intervals.map((i) => ({
      start_s: i.start_s, end_s: i.end_s, text: i.text, translation: i.translation, note: i.note, from_candidate: i.from_candidate,
    })),
    verdicts: doc.verdicts.map((v) =>
      v.on === "proposal"
        ? { on: "proposal", id: v.id, verdict: v.verdict }
        : { on: "candidate", start_s: v.start_s, end_s: v.end_s, phonemes: v.phonemes, fit: v.fit, verdict: v.verdict },
    ),
    proposals: doc.proposals.map((p) => ({
      id: p.id, start_s: p.start_s, end_s: p.end_s,
      ...(p.placed_start_s === undefined ? {} : { placed_start_s: p.placed_start_s, placed_end_s: p.placed_end_s }),
      text: p.text, gloss: p.gloss, list: p.list, entry: p.entry, written: p.written, source: p.source,
      context: p.context.map((c) => ({ entry: c.entry, written: c.written, gloss: c.gloss })),
    })),
  };
  return `${JSON.stringify(ordered, null, 2)}\n`;
}

/**
 * Read an annotation file for the recording of `summary`. Refuses another
 * format, another recording, and a file that breaks the document's rules.
 */
export function parse(fileText, summary) {
  let read;
  try {
    read = JSON.parse(fileText);
  } catch {
    throw new Error("This is not an annotation file of the recording inspector.");
  }
  if (read === null || typeof read !== "object" || typeof read.format !== "string" || !read.format.startsWith("recording-inspector-annotations/")) {
    throw new Error("This is not an annotation file of the recording inspector.");
  }
  if (!READS.includes(read.format)) throw new Error(`This annotation file has the format ${read.format}; this page reads ${READS.join(" and ")}.`);
  if (read.recording?.sha256 !== summary.sha256) throw new Error("These annotations are of another recording.");
  const doc = create(summary, typeof read.model?.sha256 === "string" ? read.model.sha256 : null);
  if (!Array.isArray(read.intervals) || !Array.isArray(read.verdicts)) throw new Error("The annotation file is incomplete.");
  doc.reviewer = text(read.reviewer);
  for (const interval of read.intervals) addInterval(doc, interval);
  for (const proposal of read.proposals ?? []) addProposal(doc, proposal);
  for (const verdict of read.verdicts) {
    if (verdict.on === "proposal") setProposalVerdict(doc, verdict.id, verdict.verdict);
    else setVerdict(doc, verdict, verdict.verdict);
  }
  return doc;
}
