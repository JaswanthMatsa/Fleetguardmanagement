---
id: POL-01
title: Driver headroom and alert policy
type: policy
provenance: FleetGuard's own rules, taken from the source code.
---
## What the headroom index means
The Cognitive Headroom Index runs from 0 to 1. It starts at 1 and loses up to 0.4 for closing eyes, 0.2 for an open mouth, 0.3 for fast steering and 0.1 for hard cornering. At 0.60 or more it is Good, from 0.45 it is Fair, from 0.30 it is Low, and below 0.30 it is Critical.
## Alert levels
Level 1 is a visual advisory. Level 2 is a vibration or strong warning. Level 3 is the loud siren. The forecast picks a level from the time left until headroom reaches its limit: more than 180 seconds is level 1, 60 to 180 seconds is level 2, and under 60 seconds is level 3.
## Why an alarm can be held back
A sudden siren during a swerve can startle the driver and make things worse. When steering is faster than 10 degrees per second or cornering is above 0.14 g, a forecast alert is held for about 3 seconds and checked again. The emergency path is never held by this gate. When headroom is under 0.35 during a manoeuvre, a stage 3 siren is lowered to vibration.
## How long recovery takes
After a warning the driver must keep their eyes open, with an eye aspect ratio of at least 0.25, for the whole recovery window. The window starts at 2.5 seconds and grows with hours driven and with earlier fatigue events. Closing the eyes again restarts the clock, so a single blink awake never clears an alert.
## Forecast confidence
A forecast needs at least 10 seconds of history and 15 samples, and a confidence of at least 0.35. Looking further than 10 minutes ahead is not attempted.
