# Intelligence

Private linked map of people, addresses, vehicles, places, and statements from the encrypted Research profiles. Nothing is shown until the same passphrase unlock used by Research decrypts those files in the browser.

## Unlock

The Intelligence tab uses `research/crypto.js` and the published `research/data*.enc.json` files. Only Karen's encrypted file is published with the site. Passphrases, encryption, and the encrypted file format are unchanged. The passphrase stays in memory for the visit and is not written into this page.

Until unlock, the list, pins, and profile details stay empty. Encrypted Research files are fetched only when a passphrase is submitted. Tabs with no published file stay empty.

Research keeps each person's graph in its own encrypted file. After unlock, Intelligence reads those graphs in memory and rebuilds one tidy entity-link model. Mixed notes, facts, and conversations are split into separate entities and joined with explicit links.

`encryptedCsvUrl` in `intelligence/config.js` is reserved for a future encrypted source and is left empty.
