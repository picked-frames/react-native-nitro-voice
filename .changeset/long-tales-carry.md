---
'react-native-nitro-voice': patch
---

Long text no longer crashes the app with KittenTTS. The model takes about 500 sounds at once and sherpa-onnx gave it all of the text, so a few long sentences were enough to go over. `speak()` now splits the text at sentence ends and plays the pieces without a gap. That also means speech starts after the first sentence instead of after the last, and `stop()` takes effect between sentences.
