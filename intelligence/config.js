/* Intelligence source.
   Default: after the Research passphrase unlock, rows come from the encrypted
   Research files (research/data*.enc.json). Nothing is fetched or shown before unlock.

   Optional future source: an encrypted spreadsheet or encrypted CSV.
   Do not put a public Google Sheet CSV URL here. A published Sheet is world-readable
   and would expose personal data. Any later sheet/CSV source must itself be encrypted
   and unlocked with the same client-side passphrase flow.
*/
window.INTELLIGENCE_CONFIG = {
  encryptedCsvUrl: "",
};
