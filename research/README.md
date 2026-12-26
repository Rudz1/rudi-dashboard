# Research

Separate private maps, kept apart. This page is not linked from the dashboard and it is not indexed. Lizzie, Heather, Jodie, Jodie Tinder, Karen and Krish each have their own encrypted file. There is no merged view: opening a tab loads only that file and shows only that graph. Duck fills only Lizzie's file. Private fills Heather's, Jodie's, Jodie Tinder's, Karen's and Krish's files. Never mix or copy one subject's data into another. Jodie Tinder is a separate tab from Jodie.

| Tab | Encrypted file |
| --- | --- |
| Lizzie | `data.enc.json` |
| Heather | `data-heather.enc.json` |
| Jodie | `data-jodie.enc.json` |
| Jodie Tinder | `data-jodie-tinder.enc.json` |
| Karen | `data-karen.enc.json` |
| Krish | `data-krish.enc.json` |

`data-heather.enc.json`, `data-jodie.enc.json`, `data-jodie-tinder.enc.json`, `data-karen.enc.json` and `data-krish.enc.json` are produced with the same encrypt tool and the same format as `data.enc.json`. Only the output filename changes.

That tool is the one `crypto.js` stays in lockstep with (`tools/encrypt.py`): AES-256-GCM, PBKDF2-HMAC-SHA256, 600000 iterations, a 16-byte salt and a 12-byte IV. The JSON file has `v`, `alg`, `kdf`, `iter`, `salt`, `iv` and `ct`. Point the tool at `research/data-heather.enc.json`, `research/data-jodie.enc.json`, `research/data-jodie-tinder.enc.json`, `research/data-karen.enc.json` or `research/data-krish.enc.json` instead of `research/data.enc.json`.

The lock screen shows only a passphrase field and Unlock. Person tabs stay hidden until a tab decrypts. The passphrase is kept in memory only. If another tab uses a different passphrase, that tab asks for its own passphrase after the page is already unlocked. The last-opened tab is the URL hash, `#lizzie`, `#heather`, `#jodie`, `#jodie-tinder`, `#karen` or `#krish`, and that hash is written only after unlock. Jodie's, Jodie Tinder's, Karen's and Krish's tabs allow a missing file and show "No entries yet" until their own encrypted file is published.

## Photos

Any person in a map — the subject, or someone they mention — can have one photo. The page shows it only when that person already has one. On the graph, the clicked person's photo sits in the empty area above the central person (the same spot for every person) while the map is at its starting view. As soon as the graph is panned, zoomed or scrolled, the photo tucks away so it does not cover nodes or links. It comes back when the map returns to that starting view, or when the person is selected again. The person profile shows the photo above the entry, so the key facts box keeps its full width. The details panel does not show the photo. If the graph is too short to have that empty band, the picture is not drawn over the nodes. With no photo, nothing is drawn there. There is no button, no frame, no placeholder and no gallery. This site never stores a photo as a plain image file.

The photo is one field on that person, `properties.photo`: a single JPEG data URL, `data:image/jpeg;base64,...`, at most about 180,000 characters. It lives only inside the tab that is open and is encrypted with the rest of that tab's file — Lizzie in `data.enc.json`, Heather in `data-heather.enc.json`, Jodie in `data-jodie.enc.json`, Jodie Tinder in `data-jodie-tinder.enc.json`, Karen in `data-karen.enc.json`, Krish in `data-krish.enc.json`. Duck writes Lizzie's file. Private writes Heather's, Jodie's, Jodie Tinder's, Karen's and Krish's files. A photo written into one tab is not copied to another. The page does not add, replace or remove photos. The bot that owns the tab writes the field onto that person's record, then saves the encrypted file the same way as the rest of their data. Editing the person's other fields keeps an existing photo.
