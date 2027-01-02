# Research

Separate private maps, kept apart. This page is not linked from the dashboard and it is not indexed. Lizzie, Heather, Jodie, Jodie Tinder, Karen and Krish each have their own tab. There is no merged view: opening a tab loads only that file and shows only that graph. Only Karen's encrypted file is published with the site. The other tabs stay empty until their own encrypted file is published. Never mix or copy one subject's data into another. Jodie Tinder is a separate tab from Jodie.

| Tab | Encrypted file |
| --- | --- |
| Lizzie | `data.enc.json` (not published) |
| Heather | `data-heather.enc.json` (not published) |
| Jodie | `data-jodie.enc.json` (not published) |
| Jodie Tinder | `data-jodie-tinder.enc.json` (not published) |
| Karen | `data-karen.enc.json` |
| Krish | `data-krish.enc.json` (not published) |

`data-karen.enc.json` uses the same encrypt tool and the same format as the other Research files. That tool is the one `crypto.js` stays in lockstep with (`tools/encrypt.py`): AES-256-GCM, PBKDF2-HMAC-SHA256, 600000 iterations, a 16-byte salt and a 12-byte IV. The JSON file has `v`, `alg`, `kdf`, `iter`, `salt`, `iv` and `ct`.

The passphrase is typed once per visit and kept in memory only. The last-opened tab is the URL hash, `#lizzie`, `#heather`, `#jodie`, `#jodie-tinder`, `#karen` or `#krish`. Tabs with no published file show an empty state after unlock.

## Photos

Any person in a map — the subject, or someone they mention — can have one photo. The page shows it only when that person already has one. On the graph, the clicked person's photo sits in the empty area above the central person (the same spot for every person) while the map is at its starting view. As soon as the graph is panned, zoomed or scrolled, the photo tucks away so it does not cover nodes or links. It comes back when the map returns to that starting view, or when the person is selected again. The person profile shows the photo above the entry, so the key facts box keeps its full width. The details panel does not show the photo. If the graph is too short to have that empty band, the picture is not drawn over the nodes. With no photo, nothing is drawn there. There is no button, no frame, no placeholder and no gallery. This site never stores a photo as a plain image file.

The photo is one field on that person, `properties.photo`: a single JPEG data URL, `data:image/jpeg;base64,...`, at most about 180,000 characters. It lives only inside the tab that is open and is encrypted with the rest of that tab's file. A photo written into one tab is not copied to another. The page does not add, replace or remove photos.
