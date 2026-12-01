# Research

Separate private maps, kept apart. This page is not linked from the dashboard and it is not indexed. Lizzie, Heather and Jodie each have their own encrypted file. There is no merged view: opening a tab loads only that file and shows only that graph. Duck fills only Lizzie's file. Private fills Heather's and Jodie's files. Never mix or copy one subject's data into another.

| Tab | Encrypted file |
| --- | --- |
| Lizzie | `data.enc.json` |
| Heather | `data-heather.enc.json` |
| Jodie | `data-jodie.enc.json` |

`data-heather.enc.json` and `data-jodie.enc.json` are produced with the same encrypt tool and the same format as `data.enc.json`. Only the output filename changes.

That tool is the one `crypto.js` stays in lockstep with (`tools/encrypt.py`): AES-256-GCM, PBKDF2-HMAC-SHA256, 600000 iterations, a 16-byte salt and a 12-byte IV. The JSON file has `v`, `alg`, `kdf`, `iter`, `salt`, `iv` and `ct`. Point the tool at `research/data-heather.enc.json` or `research/data-jodie.enc.json` instead of `research/data.enc.json`.

The passphrase is typed once per visit and kept in memory only. The last-opened tab is the URL hash, `#lizzie`, `#heather` or `#jodie`. Jodie's tab allows a missing file and shows "No entries yet" until its own encrypted file is published.

## Photos

Any person in a map — the subject, or someone they mention — can have one photo. It is shown only when that person has one, at the top-left of their entry (the person profile, and the details panel when that person is selected). With no photo, that spot is blank: no frame, no placeholder and no empty box. There is no gallery, and this site never stores a photo as a plain image file.

The photo is one field on that person, `properties.photo`: a single resized JPEG data URL. It lives only inside the tab that is open. Click Save and the existing encrypt path writes it into that tab's file with everything else — Lizzie in `data.enc.json`, Heather in `data-heather.enc.json`, Jodie in `data-jodie.enc.json`. A local draft stays in that tab's own browser key, still encrypted. Duck fills Lizzie's file. Private fills Heather's and Jodie's files. Attaching a photo on one tab does not copy it to another.

To attach one later: unlock the tab, open the person, choose Add photo, then Save. The picture then appears at the top-left. Replace overwrites the one photo. Remove clears it and the spot goes blank again. Save encrypts that tab's file with or without it.
