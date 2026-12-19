# AI-Assisted Feature: Slot Suggestion

## 1. Use case and why it is appropriate
**Feature:** On the *Book a Slot* page a patient types a short preference (for example "tomorrow morning" or "Friday after 2pm") and the assistant suggests **one** open appointment slot.

**Why this use case:** it is bounded (one input, one output), low risk (no diagnosis, no medical advice), easy to verify (the suggestion must be one of the open slots the server already knows), and optional (the normal slot grid always remains available).

**What the AI does not do:** it does not book, cancel, diagnose, triage, or see any patient identity.

## 2. How it works
1. Patient submits text to `POST /schedule/suggest` (patients only; staff and guests are blocked by the existing role middleware).
2. Server validates the text (1-200 characters, control characters removed) and applies a 3-second per-user cooldown.
3. Server builds the list of **open** slots for the next 7 days (`lib/queue.js -> upcomingOpenSlots`).
4. `lib/ai.js` sends the preference text and that list to the provider.
5. The reply is **verified**: it must be JSON and the date/time must exactly match one open slot. Anything else is discarded.
6. The page shows the suggestion with a **Book this slot** button. Booking uses the normal `POST /schedule`, which validates again (past slots, capacity, one booking per day).

## 3. Inputs and outputs
| | Details |
|---|---|
| Input (from patient) | Free text, max 200 characters |
| Input (from server) | Open slots, e.g. `2026-12-22 09:00` |
| Expected AI output | `{"date":"YYYY-MM-DD","time":"HH:MM","reason":"short text"}` or `{"none":true}` |
| Result shown | Suggested slot + short reason, or a message (no match / unavailable / could not verify) |

## 4. Providers (instructor-approved options)
Set in `.env`:

| `AI_MODE` | Behaviour |
|---|---|
| `mock` (default) | Local rule-based mock endpoint. No network, no API key, no cost. Understands today/tomorrow/weekday, morning/afternoon, "after/before/at H". |
| `http` | Calls `AI_API_URL` using the OpenAI-compatible chat-completions format (works with many hosted APIs and local model servers). Optional `AI_API_KEY`, `AI_MODEL`, `AI_TIMEOUT_MS`. Use only the API/model your instructor approved. |

## 5. Privacy
- Sent to the provider: only the preference text and the list of open date/time slots.
- **Not** sent: name, Patient ID, password, appointment history, QR tokens.
- The preference text is **not stored** and **not logged**. The log line records only mode, result status and duration.
- The page tells patients not to enter medical or personal details.
- API keys live only in `.env` (ignored by Git). Never commit them.
- In `mock` mode nothing leaves the server.

## 6. Limitations
- Understanding is limited. The mock only knows simple phrases; a real model may misread dates or time zones.
- AI output can be wrong or inconsistent, which is why it is verified against real slots and shown with a visible notice.
- Only the next 7 days are considered, matching the booking rules.
- A slot can become full between the suggestion and pressing **Book**; the booking step will then show an error.
- English only (tested). Not medical advice.

## 7. Fallback behaviour
| Situation | What the patient sees | What the system does |
|---|---|---|
| Empty or over-long text | Inline error under the box (HTTP 400) | No provider call |
| Asking again within 3 seconds | "Please wait a few seconds" (HTTP 429) | No provider call |
| Provider timeout / network / HTTP error | "The AI assistant is unavailable right now. You can still pick a slot yourself below." | Error logged, manual booking unaffected |
| Provider returns bad JSON or a slot that is not open | "The assistant gave an answer we could not verify, so we ignored it." | Output discarded |
| No slot matches | "No open slot matches that request..." | Nothing booked |

**Demonstrating the fallback:** set `AI_MOCK_FAIL=timeout` (or `error`, `invalid`) in `.env`, restart, submit a preference, take a screenshot, then remove the line.

## 7a. User notice
Shown under the form on every visit: *"AI suggestions can be wrong. Check the date and time before you book. This is not medical advice. You can always choose a slot yourself below."*

## 8. Testing
`npm test` runs `tests/ai.test.js` (9 tests: input cleaning, mock matching, failure fallbacks, rejection of invented slots, reason capping, missing URL, cooldown). No packages or network needed.

Manual checks: "tomorrow morning" -> suggestion; "sunday 3am" -> no-match message; empty box -> error; `AI_MOCK_FAIL=timeout` -> unavailable message and the grid still works.
