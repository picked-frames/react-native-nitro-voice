# Models for the react-native-nitro-voice example app

The [react-native-nitro-voice](https://github.com/picked-frames/react-native-nitro-voice)
example app downloads these files. They are third-party models, each under its
own licence. Before you ship one in a product, check its licence yourself.

Every archive was repacked from upstream's `.tar.bz2` to `.zip`, with
`espeak-ng-data` removed where present. A licence file was added where upstream
shipped none; each case is noted below. Otherwise nothing has changed, and the
single files are byte-identical to upstream. `manifest.tsv` gives the sha256
of every file and of the upstream artifact it came from. Licence texts are in
`licenses/`.

## Speech to text

**`models/sherpa-onnx-streaming-zipformer-en-2023-06-26.zip`**
Streaming Zipformer transducer, trained on LibriSpeech by the
[k2-fsa/icefall](https://github.com/k2-fsa/icefall) project and published by
[sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models).
Apache-2.0. `LICENSE` added (`licenses/Apache-2.0.txt`).

**`models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8.zip`**
[parakeet-tdt-0.6b-v2](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v2) by
NVIDIA, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
and provided as is, without warranties. Changes: the sherpa-onnx project
exported it to ONNX and quantised it to int8.

**`models/sherpa-onnx-whisper-tiny.en.zip`**
OpenAI's [Whisper](https://github.com/openai/whisper) tiny.en, exported to ONNX
by sherpa-onnx. MIT, Copyright (c) 2022 OpenAI. `LICENSE` added
(`licenses/MIT-openai-whisper.txt`).

**`models/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09.zip`**
[SenseVoiceSmall](https://github.com/FunAudioLLM/SenseVoice) by FunAudioLLM
(Alibaba Group), fine-tuned for Cantonese by ASLP-lab
([WSYue-ASR](https://huggingface.co/ASLP-lab/WSYue-ASR)) and converted by
sherpa-onnx. Under the FunASR Model Open Source License Agreement v1.1, which
covers fine-tuned models. `MODEL_LICENSE` added
(`licenses/FunASR-MODEL_LICENSE.txt`). The fine-tune was trained on
WenetSpeech-Yue, which is CC BY-NC 4.0, so commercial use is unclear.

## Text to speech

**`models/kokoro-en-v0_19.zip`**
[Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) v0.19 by hexgrad.
Apache-2.0. The archive includes its `LICENSE`.

**`models/kitten-nano-en-v0_1-fp16.zip`**
[KittenTTS](https://github.com/KittenML/KittenTTS) nano v0.1 by KittenML.
Apache-2.0. The archive includes its `LICENSE`.

**`models/lexicon-en-us.txt`**
sherpa-onnx's [shared English word-to-phoneme lexicon](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models).
The voices above need it under sherpa-onnx 2.x. Its header says it was built
from CMUdict and `en_list`, which is espeak-ng's English dictionary. Its
multi-word entries copy `en_list`, and its pronunciations use espeak-ng's
phonemes. Upstream states no licence for it. Because it appears to be derived
from espeak-ng, it is distributed here under espeak-ng's licence,
GPL-3.0-or-later (`licenses/GPL-3.0.txt`), together with CMUdict's notice
(`licenses/BSD-2-Clause-cmudict.txt`). It is plain text, unmodified, so the
file is its own source. Apps read it as data at run time and do not link it.
It is hosted until a lexicon with a clear licence is available.

## Voice activity detection

**`models/silero_vad.onnx`**
[Silero VAD](https://github.com/snakers4/silero-vad) by the Silero Team, as
re-exported by sherpa-onnx. MIT, Copyright (c) 2020-present Silero Team
(`licenses/MIT-silero-vad.txt`).

## Language model

**`models/Qwen3-0.6B-Q4_K_M.gguf`**
[Qwen3-0.6B](https://huggingface.co/Qwen/Qwen3-0.6B) by the Qwen team (Alibaba
Cloud), quantised to GGUF Q4_K_M by
[Unsloth](https://huggingface.co/unsloth/Qwen3-0.6B-GGUF). Apache-2.0
(`licenses/Apache-2.0.txt`).

## Not hosted

**TEN VAD** is licensed under Apache-2.0 plus Agora's conditions. Those
conditions forbid deploying it in a way that lets third parties build
competing applications, and a public bucket for developers would do exactly
that. Get it from [TEN-framework/ten-vad](https://github.com/TEN-framework/ten-vad)
under its own terms; the library supports it.

**Piper `en_US-amy-low`** is a CC BY-SA 4.0 voice fine-tuned from Piper's Ryan
voice, whose dataset is CC BY-NC-SA 4.0.

---

This file records our reading of each licence. It is not legal advice.
