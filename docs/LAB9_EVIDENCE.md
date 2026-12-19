# Lab 9: Consume a REST API

**Approved API used:** Nager.Date Public Holidays (`https://date.nager.at/api/v3/publicholidays/{year}/PH`), no API key needed.

## Where each procedure step is done
| Step | Where |
|---|---|
| 1. Inspect API in Postman | `postman/Clinic_Cue.postman_collection.json`, folder "Lab 9" |
| 2. GET requests and status codes | "GET public holidays for the Philippines (200 OK)" and "GET invalid country code (error case)" |
| 3. Parse JSON in the app | `lib/externalApi.js` (`res.json()`, checks the result is an array) |
| 4. Display selected data | Home page, "Upcoming Public Holidays": name, local name, date only (3 items) |
| 5. Timeout / error / no data | `lib/externalApi.js`: 4 s timeout, HTTP error, network error, bad response, empty list; the Home page still loads in every case |

## Evidence checklist (take screenshots yourself)
1. Postman: request 1 showing **200 OK** and the JSON body.
2. Postman: request 2 showing the error status (e.g. 404) and the tests passing.
3. Home page showing the holidays list.
4. Error handling, one screenshot each (edit `.env`, restart, refresh Home, then remove the line):
   - Timeout: `HOLIDAYS_TIMEOUT_MS=1` -> "The holiday service took too long to respond."
   - HTTP error: `HOLIDAYS_API_BASE=https://date.nager.at/api/v3/bad` -> "The holiday service returned status 404."
   - Offline (turn off Wi-Fi, restart) -> "Holiday information is unavailable right now."
5. The code in `lib/externalApi.js` in your editor.

Note: successful results are cached for 6 hours, so restart the server before each error demo.
