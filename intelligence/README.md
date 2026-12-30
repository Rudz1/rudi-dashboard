# Intelligence

Separate from Research person profiles. This tab reads rows from a spreadsheet and can plot any row that has coordinates on the map with the same thin pin and connector-box styling.

## Source (one place)

Edit `intelligence/config.js`:

- `csvUrl`: published Google Sheet CSV URL. Leave empty to use the local sample.
- `sampleCsv`: local fallback file (`sample.csv`).

To publish a Google Sheet as CSV: File → Share → Publish to web → the Intelligence sheet → CSV. Paste that URL into `csvUrl`.

Until a real sheet exists, the page loads `sample.csv`. Every sample row is invented. Do not put real personal data in the sample file.

## Column schema

Header row, UTF-8 CSV. Extra columns are ignored. Column names are case-insensitive.

| Column | Required | Meaning |
| --- | --- | --- |
| `id` | yes | Stable unique id for the row. Used by `linked_to`. |
| `title` | yes | Name shown on the list, pin box, and nested button. |
| `category` | no | Short type such as `place`, `person`, `vehicle`, `object`, `note`. |
| `address` | no | Street or place text. |
| `lat` | no | Latitude, decimal degrees. Needed to draw a map pin. |
| `lng` | no | Longitude, decimal degrees. Needed to draw a map pin. |
| `linked_to` | no | Other row ids, separated by `;` or `,`. Those rows become expandable buttons inside the info box. Nested links can themselves have `linked_to`, so a place can open a car, and the car can open an owner. |
| `details` | no | Free text shown in the box. |
| `date` | no | Date text, preferably `YYYY-MM-DD`. |
| `source` | no | Where the row came from. |

Rows without `lat`/`lng` stay off the map and appear only as nested linked entities (or in the Intelligence list).

## Map

Pins, cluster explode, and connector boxes match the Map tab. Clicking a pin opens its box and does not zoom or pan. Clicking a cluster number fits those dots in view and shows them at their real locations.
