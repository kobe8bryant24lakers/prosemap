# Tidewatch 1.0

> A made-up project for the ProseMap product tour.

Tidewatch tells harbour crews when the water is deep enough to sail.

## How an alert reaches the crew

```mermaid
flowchart LR
  gauge([Tide gauge]) --> check{Deep enough?}
  weather([Weather feed]) --> check
  check -->|Yes| alert[Alert the crew]
  check -->|Not yet| wait[Wait 10 minutes]
  alert --> log[(Harbour log)]
```

## Before launch

- [x] Read the tide gauge every minute
- [x] Test the alert with two crews
- [ ] Write the night shift guide
- [ ] Switch on live alerts

## Who gets which alert

| Crew | How early | How |
| --- | --- | --- |
| Pilot boats | 30 minutes | Radio |
| Ferries | 60 minutes | Phone |
| Harbour office | At every change | Wall screen |

## What the alert says

We should make the alert easier to understand and then send it to all of the crews, so that everyone knows what they have to do when it arrives.

## One alert, step by step

```mermaid
sequenceDiagram
  participant G as Tide gauge
  participant T as Tidewatch
  participant C as Ferry crew
  G->>T: Water level 4.2 m
  T->>T: Compare with the ship
  T-->>C: Clear to sail at 14:20
  C->>T: Confirmed
```

## Launch week

During the first week it would be good if we could keep the old phone calls running at the same time, just in case something goes wrong.

1. Monday: run beside the phone calls.
2. Wednesday: ask every crew what was unclear.
3. Friday: decide whether to switch over.
