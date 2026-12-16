# Offline AI Check

The editor contains the interface, document extraction, PDF and CSV reporting, and local storage. The separately distributed scoring module runs in the browser or desktop process. A normal Git clone contains neither the module nor the Standard model. Anyone with a copy of a distributed app or package can inspect it. Checksums detect changed files when the manifest is trusted.

## Setting up a build

Run `npm ci --legacy-peer-deps` followed by `npm run engine:install`. This fetches the two assets listed in [engine.json](../../engine.json) from the engine-only prerelease and verifies their sizes and SHA-256 hashes. To prepare a build without network access, first install dependencies and point `SCHOLARDRAFT_ENGINE_DIR` at a folder containing both pinned assets. Reuse the same install command. It checks existing files before trying to obtain replacements. Use `npm run engine:check` for verification without any downloads. Never commit generated assets or source maps.

Use `npm run build` for web or `npm run build:electron` for desktop. For the optional Deep model mirror, see [Deep installation](model-release.md). Deep uses a separately verified third-party network and runtime. The app does not require an AI service. Install or import a model before disconnecting. Browser users need to load the editor first. The installed desktop app works from local files.

The updated checker reads its binary English v2 model and previously verified v2 JSON files. Existing v1 installations retain the upgrade option. Earlier desktop versions require their original JSON for manual installation. The new package cannot be imported into an old app. Older source snapshots that originally contained the scoring implementation are historical records and may no longer build independently.

## Interpreting results

This is an experimental English drafting aid. A high result cannot establish authorship. On the [45,943-passage comparison](current-benchmark.json), Enhanced Standard flagged 59.66% of generated samples and 1.92% of historical human samples. It flagged 38.79% of a separate group of 1,191 contemporary human-labelled abstracts where actual AI use is unknown. The passage results do not evaluate whole-paper scoring, Deep or Hybrid.

The overall paper result can be high even when every passage scores lower. With Enhanced draft check enabled, recurring sentence patterns in separate parts of a paper can set a minimum score of 75. The report also shows the weighted score before that step. A 75/100 signal does not mean that 75% of the paper was written by AI.

In a small whole-paper comparison, high flags rose from 6 to 9 of 14 heavily rewritten AI drafts in each mode. The three additional flags were on examples inspected during development. Both fresh rewrites remained uncertain. The examples share a rewriter and largely cover related topics. The three modes use the same paper comparison and are not independent tests.

Enhanced Standard yielded no high paper flags on 964 historical human originals or 179 lightly edited versions. One original was uncertain. Most originals were biomedical articles, 31 contributed to fitting the new comparison, and edits reused source papers. Results on other subjects and contemporary drafts may differ.

## Credits

See the [distributed notices](../../public/ai-check-notices.txt) for sources, adaptations and license links. Reasoning comparisons include quantized, averaged weights derived from MathArena by Dekoninck and colleagues, ProofLang and MATH under CC BY-SA 4.0. Scientific and sentence comparisons credit VoightKampffLabs under CC BY 4.0. Additional sources include DetectRL, Tamarillo, TUM and historical PMC research. Deep's upstream network and runtime notices are included in the model ZIP. These terms continue to apply to the corresponding materials.
