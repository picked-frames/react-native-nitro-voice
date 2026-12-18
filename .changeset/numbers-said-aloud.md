---
'react-native-nitro-voice': patch
---

English voices that read from a lexicon now say numbers instead of skipping them. `speak()` writes out amounts of money, times, decimals, percentages, ordinals, years and ranges first, for KittenTTS and for any voice whose lexicons are named as English. The same rules are exported as `spellOutNumbers()` for lexicons named otherwise.
