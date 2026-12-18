---
'react-native-nitro-voice': patch
---

Words with a curly apostrophe, such as "you’ll" or "it’s", are no longer skipped. Language models and phone keyboards often write them that way, but lexicons only have the straight apostrophe, so `speak()` now straightens apostrophes inside words first.
