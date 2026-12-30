# Intelligence

Private linked map of people, addresses, vehicles, places, and statements from the encrypted Research profiles. Nothing is shown until the same passphrase unlock used by Research decrypts those files in the browser.

## Unlock

The Intelligence tab uses `research/crypto.js` and the existing `research/data*.enc.json` files. Passphrases, encryption, and the encrypted file format are unchanged. The passphrase stays in memory for the visit and is not written into this page.

Until unlock, the list, pins, and profile details stay empty. Encrypted Research files are fetched only when a passphrase is submitted.

Research keeps each person's graph in its own encrypted file. After unlock, Intelligence reads those graphs in memory and rebuilds one tidy entity-link model. Mixed notes, facts, and conversations are split into separate entities and joined with explicit links.

## Link schema

Every entity has:

| Field | Meaning |
| --- | --- |
| `id` | Stable id, `{tab}:{type}:{key}` |
| `type` | `person`, `address`, `place`, `vehicle`, `plate`, `colour`, `statement`, `mention`, `pet`, `organisation`, or `event` |
| `title` | Label shown in the list, pin box, and nested button |
| `fields` | Type-specific values. A vehicle uses `plate`, `make`, `model`, and `colour`. An address uses `address`. A plate uses `plate`. |
| `links` | Explicit joins: `{ from, to, rel, source }` |
| `source` | Where the record came from (Research sources text, or the tab label) |
| `details` | Free text that does not belong in a structured field |
| `date` | Date text when the Research record has one |
| `address` / `lat` / `lng` | Location text and coordinates when known. Coordinates are needed to draw a map pin. |

Links are stored in both directions so a chain can be followed either way.

Typical chains:

- plate → vehicle (`identifies`) and plate → colour
- vehicle → address (`seen_at`) and/or vehicle → person
- person → address (`lives_at`) and person → name-source mention (`name_source`)
- statement → plate / vehicle / address / person (`mentions_*` or the original Research link label)

In the Intelligence list and in the map info boxes, linked entities are expandable nested items, so a chain such as person → address → car can be opened step by step.

## Map

Pins, cluster explode, and connector boxes match the Map tab. Clicking a pin opens its box and does not zoom or pan. Clicking a cluster number fits those dots in view and shows them at their real locations.

## Optional future spreadsheet source

A public Google Sheet published as CSV is not used. That would put personal data on a world-readable URL.

If a spreadsheet is added later, it must be encrypted first and unlocked with this same passphrase flow. `encryptedCsvUrl` in `intelligence/config.js` is reserved for that future encrypted source and is left empty.

The old fake sample CSV is not loaded.
