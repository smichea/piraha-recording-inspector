# Pirahã recording tools

The built copy of <https://smichea.github.io/piraha-recording-inspector/>: a
home page, a news page, terms, and under `tool/` the recording inspector with
an experimental Pirahã phoneme model.

The inspector measures a 16-bit PCM WAV recording inside the browser and does
not upload it. Its phoneme and word candidates are a machine's reading, not a
transcription; most word candidates are wrong.

Licences: code under MIT ([LICENSE.txt](LICENSE.txt)); the model, the word
list and the screenshot derive from the UCLA Phonetics Lab Archive and carry
its noncommercial terms ([NOTICE.txt](NOTICE.txt)); the photograph of the
Maici river is by Mariana PA Vasconcelos, CC BY-SA 4.0. The larger reader
(`tool/phoneme_reader.js`, when this copy has one) contains part of OpenAI's
Whisper tiny encoder, MIT licence, with reading layers under the UCLA
archive's terms; the FLAC and MP3 decoders are symphonia's, MPL-2.0. Details
in [terms.html](terms.html) and [NOTICE.txt](NOTICE.txt).
