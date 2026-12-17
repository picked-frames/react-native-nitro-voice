---
'react-native-nitro-voice': patch
---

`speakUntilDone()` now resolves when `stop()`, `destroy()` or another `speak()` cuts the speech short. It used to wait forever, so an app that let people interrupt a reply never got past the `await`. `onDone` still fires only when the speech has played to the end.
