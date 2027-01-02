# 331 — People's status: the dot on a photo in Teams

Back to [300](300-teams-and-email.md).

*(Sean, 2026-12-31: "for teams chat, can we show the person's status like what ms teams client does?")* The Teams
client's own status needs one more permission of Microsoft's, which not every company gives. *(Sean: "we still want this
function for other companies that may allow the permission", and where it isn't allowed "we will just show what we can
show".)* The rest are my calls.

*Built 2026-12-31 (branch `teams-status`).*
Merged locally into main in `fa913bfd` and
included in 1.1.64.

## What shows

A small dot on the photo of the other person in a chat of two: in Chats, in Needs you, and with its words beside the
name at the top of the chat's tab. Hovering over the photo says the words. Each kind has a mark of its own, so that none
is told by its color alone:

| Dot | Words |
| --- | --- |
| green, a tick | Available |
| red, full | Busy, In a call, In a meeting |
| red, a bar | Do not disturb, Presenting, Focusing |
| yellow, a clock's hands | Away, Be right back |
| a gray ring | Offline |
| a purple ring, a bar | Out of office |

Someone out of office who is there all the same keeps his own dot, and the words say both: "Available, out of office".
No dot: a group, a meeting, a channel, someone of another company, and whoever Microsoft says nothing about, or
something this version doesn't know.

## Where it comes from

Two ways, the first that the sign-in allows:

1. **Microsoft's own status** (presence), with `Presence.Read.All`: `POST /communications/getPresencesByUserId`
   ([Microsoft's page](https://learn.microsoft.com/graph/api/cloudcommunications-getpresencesbyuserid)), up to 650
   people a request. All of the table above.
2. **Their calendars' free/busy**, with the calendar permission ([note 313](313-teams.calendar.md#permission)):
   `POST /me/calendar/getSchedule`, 20 addresses a request, at most 200 people, the newest chats first. It knows only
   "Busy (from the calendar)" and "Out of office (from the calendar)", and the words say so: a calendar can't tell who
   is at his desk. So free and tentative show nothing, rather than a green dot that may be wrong. With
   `teams.calendar.show` off, the calendars aren't asked for this either.

With neither, there are no dots, and nothing else changes.

```
 every minute, and as        status.js                     Microsoft
 the sidebar shows              |                              |
 ------------------------------>|  the token has               |
                                |  Presence.Read.All?          |
                                |-- yes: getPresencesByUserId->|
                                |<------------- status --------|--> dots
                                |                              |
                                |-- no, or refused (403):      |
                                |   getSchedule, two hours     |
                                |   ahead in steps of 5 min -->|
                                |<------------- free/busy -----|--> dots, by the clock
                                |                              |
                                |-- no calendar either: ask nothing, no dots
```

- **How often:** each minute while the sidebar or the tab of a chat of two is in sight, four times slower in a window
  without the focus, and backing off when Microsoft asks. Out of sight, nothing is asked.
- **The calendars** are read again after 10 minutes only. Each answer covers two hours in steps of five minutes, so a
  meeting starts and ends by the clock, with no request.
- **Somebody new in the list** is asked about at once, and so is everybody when a step has brought a permission.
- **A failure** shows nowhere but the log, and says nothing about the sign-in: the chat list's own reads do that. What
  was known goes on showing for a while: Microsoft's status for 15 minutes, a calendar's until its two hours are over.
- **A 403** goes on to the next way in the same run. The way refused isn't asked again until the token changes, about an
  hour.
- Nothing of it is written to disk, and it goes at Sign Out.

## The permission

It follows the calendar's rules, with one difference: a token that lists no permissions hasn't got this one.

- **A company's own app, or a token file:** it has what its login has. Nothing is asked or offered.
- **Agentic Works' own app:** a line over Chats, "See who's available, busy or away." with **Allow** and **Not now**.
  Allow is a step of its own, never a part of the first sign-in, so a company that doesn't allow it blocks nothing else.
  Microsoft lets the user say yes himself, unless his company has switched that off. A refusal says "Status wasn't
  allowed. Your company may have to approve it.", with **Try again**.
- Once allowed, the later steps (channels, mail, calendar) keep it in their requests, and a new sign-in asks for it
  again with mail and the calendar, in one step. Sign Out forgets it.
- **Refused later**, after it was allowed: Microsoft refuses a whole request for one permission, and doesn't say which.
  So a step that fails with status in it forgets the status: the next try has the rest, and the line over Chats is back.
- **Not now** puts the line away for good, until Sign Out, or until the setting is turned off and on again.
- **The setting `teams.status.show`**, on by default: off, the dots go at once, and neither way is asked.

## Limits

- By the calendar, a meeting made or moved in the last 10 minutes may not show yet.
- Several windows each ask for themselves.
- The status message a person writes isn't shown, nor your own status, nor is there a way to set it.
- Email's photos have no dot.

## Where it lives

`parts/teams/src/status.js` (both ways, and what is kept), wired in `extension.js`; `media/statusDot.css`, for both
pages; the permission in `auth.js`, `deviceCode.js` and `editorAuth.js`. Tests: `parts/teams/test/status.test.js`, and
"status:" in `host.test.js`.
