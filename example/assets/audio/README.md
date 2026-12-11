# Test audio

Speech the example can feed in place of the microphone ("Use test audio" on the
recognition screens), so STT and VAD can be checked on a simulator or emulator
and give the same result every run.

| File | Length | LibriSpeech ID | Transcript |
| --- | --- | --- | --- |
| `nightfall.wav` | 6.6 s | 1089-134686-0001 | AFTER EARLY NIGHTFALL THE YELLOW LAMPS WOULD LIGHT UP HERE AND THERE THE SQUALID QUARTER OF THE BROTHELS |
| `scarlet-letter.wav` | 16.7 s | 1221-135766-0002 | GOD AS A DIRECT CONSEQUENCE OF THE SIN WHICH MAN THUS PUNISHED HAD GIVEN HER A LOVELY CHILD WHOSE PLACE WAS ON THAT SAME DISHONOURED BOSOM TO CONNECT HER PARENT FOR EVER WITH THE RACE AND DESCENT OF MORTALS AND TO BE FINALLY A BLESSED SOUL IN HEAVEN |

Both are 16 kHz mono 16-bit PCM, copied unmodified from `test_wavs/0.wav` and
`test_wavs/1.wav` in sherpa-onnx's
`sherpa-onnx-streaming-zipformer-en-2023-06-26` release.

## Licence

From the [LibriSpeech ASR corpus](https://www.openslr.org/12) (test-clean) by
Vassil Panayotov, Guoguo Chen, Daniel Povey and Sanjeev Khudanpur, licensed
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). LibriSpeech is
derived from public-domain LibriVox audiobook recordings.
