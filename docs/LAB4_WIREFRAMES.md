# Lab 4: Wireframes, Navigation Flow and Usability

**Primary User:** Patient of a small clinic (secondary user: clinic staff)
**Main Goal:** Book a check-up slot quickly and know when to go and where they are in the queue, without waiting at the clinic.
**Staff goal:** See today's queue, verify a patient's QR code and call the next patient.

## Wireframes (low fidelity)

### 1. Home / Dashboard
```
+--------------------------------------+
| Clinic Cue            [Menu]         |
| Home | Services | About              |
+--------------------------------------+
|        Welcome to Clinic Cue         |
|    Skip the line, not the care.      |
|        [ Book Appointment ]          |
+--------------------------------------+
| [Next Appointment] [Queue Position]  |
+--------------------------------------+
| Clinic Notice                        |
| Upcoming Public Holidays             |
+--------------------------------------+
|               Footer                 |
+--------------------------------------+
```

### 2. Schedule and Book
```
+--------------------------------------+
| Navbar                               |
+--------------------------------------+
| Book a Check-up Slot                 |
| [AI] When would you like to come?    |
| [__________________] [Suggest]       |
| (AI notice: may be wrong)            |
| Date: [____]  [Show slots]           |
| [ ] Hide full or passed slots        |
| +-----+ +-----+ +-----+ +-----+      |
| |08:00| |09:00| |10:00| |11:00|      |
| |5left| |5left| |Full | |2left|      |
| |Book | |Book | |  -  | |Book |      |
| +-----+ +-----+ +-----+ +-----+      |
| [ Return To Home ]                   |
+--------------------------------------+
```

### 3. My Queue
```
+--------------------------------------+
| Navbar                               |
+--------------------------------------+
| My Queue                             |
| +----------------------------------+ |
| | 2026-12-22 . 09:00               | |
| | Status: booked                   | |
| | Queue position: #3               | |
| |        [ QR CODE ]               | |
| | [Cancel]                         | |
| +----------------------------------+ |
+--------------------------------------+
```

### 4. Staff Queue
```
+--------------------------------------+
| Today's Queue                        |
| [Total][Waiting][In][Done][Abs][%]   |
| [Now serving + Call next] [Verify QR]|
| Table: Time | Patient | Status | Act |
| Last 7 days report                   |
+--------------------------------------+
```

## Navigation flow
```
                 HOME
                  |
   +--------+-----+------+---------+
   |        |            |         |
SERVICES  ABOUT        LOGIN    REGISTER
   |                     |
   +--> (patient) --> MY QUEUE <--> SCHEDULE (book / AI suggest)
   |                     |
   |                  RECORDS
   |
   +--> (staff) --> STAFF QUEUE --> QR check-in --> STAFF QUEUE
Any page --> "Return To Home" / navbar. Unknown URL --> 404 --> Home.
```

## UI/UX principles applied
| Principle | Where |
|---|---|
| Consistency | Shared head/navbar/footer partials, one Bootstrap theme in `style.css` |
| Visual hierarchy | Large headings, queue position shown as a big number, primary buttons |
| Readability | 1.05rem base font, dark text on light background |
| Simplicity | One main action per page |
| Feedback | Flash messages after every action, inline form errors, "Full/Passed" slot labels |
| Accessibility | Labels on every input, `aria-live` on dynamic text, alt text on QR |

## Responsive test log (fill in with your own screenshots)
| Width | Navigation usable | Text readable | No overlap | No horizontal scroll | Notes |
|---|---|---|---|---|---|
| 375 px (mobile) | [ ] | [ ] | [ ] | [ ] | |
| 768 px (tablet) | [ ] | [ ] | [ ] | [ ] | |
| 1366 px (desktop) | [ ] | [ ] | [ ] | [ ] | |

Open Chrome/Edge, press F12, then Toggle Device Toolbar. Save at least one desktop and one mobile screenshot.

## Peer usability check (to be completed by another student or group)
Tasks given without instructions: (1) Register and log in. (2) Book a slot for tomorrow. (3) Find your queue position and return Home.

| Statement | Yes | No |
|---|---|---|
| Navigation was easy to understand | [ ] | [ ] |
| Important information was easy to find | [ ] | [ ] |
| Text was readable | [ ] | [ ] |
| Buttons/links were understandable | [ ] | [ ] |
| Mobile layout worked properly | [ ] | [ ] |
| Overall interface was easy to use | [ ] | [ ] |

Evaluator comments (at least 3): 1. ______ 2. ______ 3. ______

## Improvements made after testing (Step 10)
Write what you changed because of the feedback: ______
