// Runs the analysis off the main thread. The file is read in pieces, so a
// long recording is never held in memory as a whole.

import { Core, analyse } from "./core.js";
// Optional parts, written by tools/phonemes/export_web.py: the phoneme model
// (base64 of a model file) and a word list (text). Each is `null` when absent.
import modelBase64 from "./phoneme_model.js";
import wordList from "./phoneme_words.js";
// What a larger reader would cost to load, or `null` when this copy has none.
// The reader itself (phoneme_reader.js, many megabytes) is only loaded when asked for.
import readerAbout from "./phoneme_reader_about.js";

function bytesOf(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const small = modelBase64 ? bytesOf(modelBase64) : null;
let reader = null; // the larger reader's bytes, once asked for
let model = small; // what analyses are read with: the small model, or the reader

/** What the page shows about the model in use. Reading it here reports a damaged one before any file is chosen. */
async function describe() {
  const core = await Core.create();
  const about = model ? core.model(model) : null;
  const entries = model && wordList ? core.words(wordList) : 0;
  // The model's SHA-256, so that annotations can say which model's candidates they judge.
  const hex = (buffer) => Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const modelSha = model && globalThis.crypto?.subtle ? hex(await crypto.subtle.digest("SHA-256", model)) : null;
  return { model: about, words: entries, modelSha, usingReader: model !== null && model === reader, reader: small ? readerAbout : null };
}

// Identifier of the analysis in progress. A newer request or a cancellation
// replaces it, and the older analysis stops at its next piece.
let current = 0;

function reason(error) {
  if (error instanceof WebAssembly.RuntimeError) {
    return "The analysis stopped unexpectedly, possibly for lack of memory.";
  }
  return error instanceof Error ? error.message : String(error);
}

self.addEventListener("message", async ({ data }) => {
  if (data.type === "cancel") {
    current = 0;
    return;
  }
  if (data.type === "use") {
    // Change between the small model and the larger reader. An analysis under way is dropped.
    current = 0;
    try {
      if (data.reader && !reader) {
        const { default: base64 } = await import("./phoneme_reader.js");
        if (!base64) throw new Error("This copy of the page has no larger reader.");
        reader = bytesOf(base64);
      }
      model = data.reader ? reader : small;
      self.postMessage({ type: "ready", ...(await describe()) });
    } catch (error) {
      model = small;
      self.postMessage({ type: "ready", ...(await describe()), problem: `The larger reader could not be loaded: ${reason(error)}` });
    }
    return;
  }
  if (data.type !== "analyse") return;
  const { id, file } = data;
  current = id;
  let lastReport = 0;
  try {
    const result = await analyse({
      model,
      words: wordList,
      name: file.name,
      size: file.size,
      read: async (offset, length) => new Uint8Array(await file.slice(offset, offset + length).arrayBuffer()),
      progress: (done) => {
        if (current !== id) return false;
        const now = performance.now();
        if (now - lastReport >= 100 || done === file.size) {
          lastReport = now;
          self.postMessage({ type: "progress", id, done, total: file.size });
        }
        return true;
      },
    });
    if (result === null || current !== id) return;
    const buffers = [result.level, result.envelope, result.activity, result.silence, result.pitch]
      .concat(result.frequencies, result.spectra, result.scores ?? [])
      .map((array) => array.buffer);
    self.postMessage({ type: "result", id, ...result }, buffers);
  } catch (error) {
    if (current === id) self.postMessage({ type: "error", id, message: reason(error) });
  }
});

// Compile the module before any file is chosen, so that choosing one needs
// nothing more from the server.
try {
  self.postMessage({ type: "ready", ...(await describe()) });
} catch (error) {
  self.postMessage({ type: "failed", message: reason(error) });
}
