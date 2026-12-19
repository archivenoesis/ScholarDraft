# Offline AI Check

ScholarDraft Desktop includes the scoring engine and Standard English model. Open AI Check and use Standard offline, including on a fresh installation. Deep and Hybrid need the optional [Deep English package](model-release.md). Text is processed on your device. Project and PDF check histories are stored separately.

The web editor does not download or run AI Check. Browser projects can be saved to a file and opened in the desktop app. Local browser check histories remain in their original profile. A new installation of an older desktop version may still look for a Standard model on the website. Upgrade to 1.7.0 or use that version's original verified import file.

## Building the editor

Public web builds need no engine access. The desktop release is prepared with a verified private build. See [release instructions](../../RELEASE_GUIDE.md). The published desktop application can be inspected by its users.

## Interpreting results

### Sentence highlights

Use **Show sentence highlights** under the overall result of a fresh check. Select a colored sentence to compare the same passage with and without that sentence. Choose **Test highlighted sentence** to try your own wording.

| Color | What happened when the sentence was included |
| --- | --- |
| Gold | The local Standard score rose. |
| Mint | The local Standard score fell. |
| Plain | The change was below 0.1 points or there was too little eligible context for a comparison. |

The three shades in each direction begin at 0.1, 2 and 10 points. Standard runs the comparison locally in every mode. It groups complete sentences within each checked passage, aiming for about 180 words. Both the original and shortened groups must be eligible. Sentences shorter than three words stay plain. A sentence can raise the score of a low-scoring passage or lower the score of a high-scoring one.

Removing text also changes length and context. The colors describe sensitivity to that change. They cannot establish authorship. These local comparisons leave the overall result unchanged. The paper examples below use a broader comparison and may highlight different sentences.

**Export highlighted PDF** includes the reviewed text, headings and color key. It reflows extracted text and may omit or alter formulas, citations and layout from an imported PDF. The regular report and CSV keep their existing text controls. Temporary editor colors disappear when the view closes or the document changes.

### Heavily rewritten drafts

With **Enhanced draft check** on, Standard, Deep and Hybrid can compare wording and sentence structure in three separate parts of a paper. The comparison requires at least three distinct eligible sections and 1,000–20,000 checked words. It runs when earlier whole-paper comparisons find no match. Similar style alone cannot raise the score through this check. The result varies with the strength of the evidence and leaves individual section scores unchanged.

Open **Score breakdown** to compare the weighted score with the result after this check. The three modes share the comparison, so identical overall scores can reflect a single finding. A score of 58 does not mean 58% of the text came from AI.

For edited technical writing, an existing match may strengthen when both the full text and part of the paper support the same technical wording comparison. A weak or contradictory third limits the adjustment. This additional comparison is capped at 70, below the high threshold of 75. It leaves earlier high results, individual passage scores and the option to turn Enhanced off unchanged.

### Locating sentence examples

When this pattern raises the overall score, **Why the paper score rose** shows the initial weighted score and the updated score. The checker samples up to 12 sentences per third. For each trial it omits one sentence, keeps the other sentences in their original thirds and recalculates the strength of this pattern. The scan can take longer on large papers. The checker shows up to one example per third, choosing the largest decrease of at least 0.1 points among the sampled sentences. A third can have no example.

Each example gives the section, paragraph, sentence number within the checked passage and an extracted page location when available. The reason describes which part of the comparison weakened when tested separately. Removing a sentence also changes the length and context. The decreases overlap and cannot be added together. They neither establish authorship nor predict the overall score after a rewrite.

Trial edits rescore the current passage in the original mode. Applying an edit clears the previous results. Run a new check to recalculate the paper score, including its section boundaries and eligibility. Older reports retain their original readings. Example text is excluded from CSV exports and only appears in PDF reports when **Include headings and excerpts in PDF** is selected.

### Evaluation of rewritten drafts

In a local Enhanced Standard comparison, high scores began at 75. The table compares the baseline before the check across thirds with the current candidate. The later adjustment for technical writing made no changes to these counts.

| Sample | Before | After |
| --- | ---: | ---: |
| Previously examined AI paper rewrites | 23/25 | 24/25 |
| Pre-2022 human research papers | 0/64 | 0/64 |
| Two light automated edits of each human paper | 0/128 | 0/128 |
| Held-back AI essays before rewriting | 30/35 | 30/35 |
| Heavily rewritten versions of those essays | 0/35 | 0/35 |

The paper rewrites influenced development and some contributed to earlier fitting. The two edited copies of a human paper share a source. The essay pairs came from [provider-labelled originals](https://www.turnitin0.com/research/datasets/dataset-180-gpt-5-6-sol-essays-across-30-majors) and [rewrites](https://www.turnitin0.com/research/datasets/dataset-humanized-gpt-5-6-sol-essays-across-30-majors) matched by subject and phrase overlap. The pairing is inferred. Five other pairs were inspected during development and excluded from the held-back comparison.

These results do not establish accuracy on AI drafts substantially rewritten by people. A person can write prose that resembles a generated draft, and extensive editing can remove the patterns this checker looks for. The score cannot reconstruct the writing process.

### Version 1.8.1

Enhanced Standard compares an abstract, introduction or conclusion with writing patterns for that type of section. It also checks structured abstracts with and without their headings. Either comparison can set a minimum score of 75. A change in passage scores can affect the overall paper score. Deep and Hybrid do not use the new comparisons.

A high score can still be uncertain. For example, a conclusion stays uncertain if both section classifiers dispute a high flag based on general agreement alone. A passage under 100 words with no separate match needs a base score of at least 75 and a final score of at least 80 to keep a high flag. An abstract with a direct draft match disputed by the abstract checks needs at least 150 words, a base score of 75 and a final score of 85. If the research comparison disputes it, both the base and the direct pattern must also reach 85. Stricter review preserves the disagreement.

On the same development samples the default desktop checker flagged 371 more generated passages and one more human passage than the previous local build. Structured abstracts from one dataset accounted for 191 of the additional detections. The checker may perform differently on other formats or generators. We used these results to select the rules, so the changes are estimates on familiar data.

On an additional set of 1,216 pre-2022 human sections the number of false flags fell from eight to five (0.411%). We used these examples to refine the conclusion check. The controls are separate from the main benchmark and should not be pooled.

### Version 1.7.3

Enhanced Standard checks whether the evidence for a high flag holds up when section headings are removed. A score of 75 or more can still be uncertain if the checks disagree. The editor and exports label those conflicts as uncertain. The table counts high flags before rounding and includes uncertain results among unflagged passages.

| Development passages | Flagged in 1.7.2 | Flagged in 1.7.3 | Unflagged in 1.7.3 | Flag rate in 1.7.3 |
| --- | ---: | ---: | ---: | ---: |
| Human, 1994–2021 | 90 | 41 | 10,374 | 0.39% |
| Direct AI | 10,676 | 10,915 | 1,632 | 86.99% |
| Phi-4 rewrites of AI drafts | 128 | 128 | 9 | 93.43% |
| Mixed revisions | 1,489 | 995 | 6,710 | 12.91% |

The human passages come from 3,966 papers. For 280 passages, the date comes from the arXiv submission identifier. Of 149 human passages scoring at least 75, 108 were marked uncertain and 41 were flagged. Mixed revisions include edited human writing, so their flag rate cannot measure detection of rewritten AI.

Results varied by generator and section. The checker flagged 247 of 257 ChatGPT abstracts in the Ma dataset, up from 235. It flagged only 40 of 726 Galactica abstracts in the TUM dataset, down from 43.

On separate AI samples, flags rose from 151 to 191 of 427 FARS sections, mainly in conclusions. They fell from 143 to 118 of 226 Agents4Science abstracts.

Short human passages were more likely to trigger a false flag. Among passages under 120 words, 23 of 1,547 were flagged (1.49%), down from 34. In the machine-learning keyword subset, flags fell from 16 to 4 of 1,301.

Separate pre-2022 controls produced no flags on 400 human passages or 50 full papers. One of 243 human abstracts was flagged with headings, and none when the same headings were removed. The two formats represent the same papers.

The checker flagged 106 of 114 AI passages rewritten by back-translation (92.98%). On the 500 AgentAlphaXiv paper pairs described below, both versions flagged 487 originals and 475 lightly edited papers. The light edits preserved most phrasing, so this test cannot tell us how well the checker handles substantial rewrites.

These datasets have been used during development. The rates cannot establish authorship or predict performance on an individual paper.

### Version 1.7.2

The overall score measures similarity on a 0–100 scale. At 75 or higher, the report describes the signal. A specific direct or rewritten label requires high-signal passages of that style covering more than half the checked words. Conflicting evidence, editing patterns and stricter flags can leave the style uncertain. The word percentages count passage matches separately. A whole-paper flag alone assigns no words to either style. A direct AI draft can resemble a rewrite.

Enhanced Standard development results at the same threshold follow. Human sources predate 2022.

| Passages | Flagged | Unflagged | Flag rate |
| --- | ---: | ---: | ---: |
| Human | 90 | 10,325 | 0.86% |
| Direct AI | 10,676 | 1,871 | 85.09% |
| Phi-4 rewrites of AI drafts | 128 | 9 | 93.43% |
| Mixed revisions | 1,489 | 6,216 | 19.33% |

Most of the direct gain came from one source. Other direct sources lost 14 detections in total. The machine-learning keyword subset had a 1.23% human flag rate. Mixed revisions include edited human work and rose from 18.08% flagged. None of 400 separate pre-2022 human passages or 50 pre-2022 human papers was flagged.

In a separate test of 500 [AgentAlphaXiv](https://huggingface.co/datasets/alphaXiv/AgentAlphaXiv) papers, 487 originals and 475 lightly edited versions were flagged. TextHumanize and HumanOR preserved a median 97.6% of distinct adjacent word pairs. This test tells us little about substantial rewrites. These development results do not predict accuracy on a particular paper.

### Version 1.7.1

Enhanced Standard flagged 10,081 of 12,547 directly generated passages (80.35%) and 95 of 10,415 human passages from sources dated before 2022 (0.91%). Excluding 280 passages dated by arXiv submission identifiers left 92 flags in 10,135 human passages. None of 20 additional human papers published in 2018–2020 was flagged.

Most of the improvement came from GPT-3 after training on a separate partition of the same archive. Detection on other generators was 7,776 of 10,145 (76.65%). False positives reached 23 of 1,301 (1.77%) in a human subset selected by machine-learning keywords.

The checker flagged 128 of 137 substantially paraphrased Phi-4 passages and 21 of 25 previously examined rewritten AI papers. Eight papers contributed to earlier training. We counted edited writing separately. These development results cannot establish performance on unfamiliar generators, rewriters or subject areas.

### Earlier evaluations

The score measures signal strength from 0 to 100. Below 20 is consistent with human writing. At 20 to under 40, AI assistance is unclear. At 40 to under 75, mixed signals suggest possible assistance. A score of 75 or higher indicates a strong AI signal. These ranges cannot establish authorship or quantify AI use.

The [30,667-passage development benchmark](passage-benchmark.json) uses the default desktop decisions after Enhanced Standard scoring and review. The desktop checker flagged 11,297 of 12,547 generated passages (90.04%), 1,129 of 7,705 mixed revisions (14.65%) and 41 of 10,415 pre-2022 human passages (0.394%). Uncertain results count as unflagged, including 108 of the 149 human scores at or above 75. Each group lists raw score counts in ascending range order. The results cover passages only. The [older comparison](current-benchmark.json) used a broader human sample and a different engine.

The overall paper result can be high even when every passage scores lower. With Enhanced draft check enabled, recurring sentence patterns in separate parts of a paper can set a minimum score of 75. The report also shows the weighted score before that step. A 75/100 signal does not mean that 75% of the paper was written by AI.

In 1.7.0, the whole-paper comparison also checks whether a longer passage retains the signal and a separate region supports it. High flags on 14 previously examined heavy rewrites went from 9 to 11. On five new condensed rewrites written after the build was fixed, the number rose from 2 to 3. One assistant wrote all five and four cover similar training tasks. The three modes share this rule. These counts cannot predict accuracy on independent sources or rewriters.

One of 1,002 additional human-labelled technical section sets moved from high to uncertain. It helped shape the safeguard for conflicting evidence. No set scored high overall after the change, although 18 still contained at least one high passage.

Enhanced Standard yielded no high paper flags on 964 historical human originals or 179 lightly edited versions. One original was uncertain. Most originals were biomedical articles, 31 contributed to fitting the new comparison, and edits reused source papers. Results on other subjects and contemporary drafts may differ.

## Credits

See the [distributed notices](../../public/ai-check-notices.txt) for sources, adaptations and license links. Reasoning comparisons include quantized, averaged weights derived from MathArena by Dekoninck and colleagues, ProofLang and MATH under CC BY-SA 4.0. Scientific and sentence comparisons credit VoightKampffLabs under CC BY 4.0. Additional sources include DetectRL, Tamarillo, TUM and historical PMC research. Deep's upstream network and runtime notices are included in the model ZIP. These terms continue to apply to the corresponding materials.
