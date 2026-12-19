# Test a trained voice

Compare checkpoints on passages the voice has never trained on. A voice that sounds right in one sentence can still rush through a story, put a pause in the wrong place or mispronounce a name. Listen for voice identity and naturalness separately.

## Record material for training and listening

Best quality adds an optional long-form pack to the original sentence script. Record one complete passage per take. Each passage is short enough to aim for 15 to 28 seconds at a natural pace, with room for its pauses. Use the delivery note as direction and read the transcript itself aloud. If the clip limit is too short for your chosen delivery, split your own script at a natural boundary and save each piece with its matching transcript. A partial take with the full text gives the trainer a mismatched example. Qwen's training format pairs each clip with its corresponding transcript and recommends using the same speaker reference across the dataset. [Qwen3-TTS fine-tuning instructions](https://github.com/QwenLM/Qwen3-TTS/blob/main/finetuning/README.md)

The short prompts cover sounds, punctuation and speaking styles. The longer passages add connected phrasing, changes of emphasis, deliberate pauses and speech in context. CMU ARCTIC is a precedent for selecting short utterances for sound coverage. The historical Harvard sentences were designed for speech-quality tests. This pack uses original English text and makes no claim of phonetic balance. [The CMU ARCTIC speech databases](https://www.isca-archive.org/ssw_2004/kominek04b_ssw.html), [IEEE Recommended Practice for Speech Quality Measurements, Appendix C](https://ieeexplore.ieee.org/document/7405210/)

Keep the short listening prompts T001 through T024, the long listening prompts T025 through T030 and the extended passages below out of your training imports. Record yourself reading the same evaluation material separately. That gives listeners your actual pronunciations, pace and delivery as a comparison for the generated audio. For names you use regularly, add an unseen sentence and record how you say it.

## Run the comparison

1. Keep the previous checkpoint. For a controlled comparison, train a baseline on the short script and a candidate on the same short script plus the longer recordings. Keep the engine, base checkpoint, trainer settings, epoch count and, where you can choose it, the source reference and random seed fixed. Record the total duration, take count and reference used by each checkpoint. The comparison captures the effect of both added audio and the new reading styles.
2. To test whether variety helps at the same audio budget, add a separate matched-duration pair. Use short clips only in one dataset and replace some clips with longer speech of similar recording quality in the other. Align usable audio durations as closely as possible and report the resulting take counts and update counts.
3. Generate the same unseen text with each checkpoint. Use the same voice settings, chosen language, export format and any pronunciation substitutions. Start with default narration settings so post-processing does not hide timing differences. For the audiobook or podcast check, synthesize and listen to a full 60- to 120-second passage. Keep visible filenames free of checkpoint labels during listening.
4. Present the source speaker first for comparison, then shuffle the order of the generated samples. Ask a listener familiar with the speaker to score identity, and have a listener who does not know which version is which score naturalness. Listen first without a transcript to judge flow, then with the script to mark word and name errors. If you're testing alone, conceal the checkpoint labels and repeat the comparison with a new order. Full passages test continuity that a single sentence may miss. [Evaluating Long-form Text-to-Speech](https://arxiv.org/abs/1909.03965), [ITU-T P.85 and its audiobook evaluation appendix](https://www.itu.int/rec/T-REC-P.85/en)

## Score each version

| What to check | What to record |
| --- | --- |
| Voice identity | Rate from 1 (sounds like a different person) to 5 (sounds closely like the speaker you heard). Note changes in accent, tone or recognizable habits. |
| Naturalness | Rate from 1 (hard to listen to) to 5 (sounds like fluent human speech). Note awkward emphasis, breath placement and changes of delivery between sentences. |
| Intelligibility | Count substituted, omitted and inserted words. Word error rate is those errors divided by the word count of the reference transcript. Use the same normalization for all versions. For example, decide how to count numerals and contractions before scoring. Treat automatic transcription as a first pass and confirm disputed words by ear. |
| Names and specialist words | Record mispronunciations out of the total target terms. Judge against how the speaker says them, even when an automatic transcript spells the word correctly. |
| Pacing | Compare total duration and the durations of roughly equal sections with the human reading. Mark unusually long unscripted gaps, skipped pauses and obvious drifting or rushing with timestamps. Use the timings to locate problems for listening. |

Keep scores by passage and by type, including short lines, connected speech and names, so a gain in one category can be weighed against misses in another. Note which errors matter for the intended use, and agree beforehand what would warrant keeping the older checkpoint. This is a small listening comparison informed by P.85. Formal benchmarking requires its own test design and listener sample.

## Extended listening passages

Read or synthesize each passage as a continuous piece. Save the human reference separately from your training library.

### Audiobook

Nell shut the front door with her elbow and stood very still. She could hear her grandfather's clock in the hall, although the hands had stopped the winter before. Then she noticed the noise was coming from the pocket of her coat. It was the little watch she'd found beneath the apple tree, ticking for the first time since she'd picked it up.

She set it on the kitchen table. There was no name on the back, just a scratch shaped like a crescent and a patch of dried mud on the crown. She fetched a cloth and rubbed until the brass caught the light. Under the mud, in letters so small she had to lean close, were three words. Come home early.

Nell waited for the ticking to stop. It didn't. Outside, the wind blew a handful of leaves across the garden path, and someone pushed the gate open just far enough for the latch to click. She knew that sound. She went back into the hall, took the spare scarf off its peg and opened the door.

“Hello, Grandad,” she said. “I thought you might be cold.”

### Podcast

I used to think the hard part of fixing a bicycle was knowing which tools to buy. Then a mechanic named Farah handed me a bent wheel and asked me to spin it slowly. I could hear a little scrape once every turn. When I slowed it down further, I could see where the rim moved toward the brake pad. That was the first time I understood what she meant by listening to the bike.

Last autumn I went back to ask how she teaches someone to spot that problem in the first place. She gave me two answers. The first was to start with a wheel that only needs a tiny adjustment. The second was to let the person make a wrong guess and check it for themselves. It was an oddly kind thing to hear from someone who could have fixed the wheel in thirty seconds.

On today's episode, we're going to try her method in the workshop. You'll hear the same wheel before the adjustment, halfway through and one last time after it turns freely. Put on headphones if you have them. Pay attention to the scrape on the left, because that's the sound we're trying to lose.
