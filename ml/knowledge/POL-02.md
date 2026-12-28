---
id: POL-02
title: Slow-building fatigue policy
type: policy
provenance: FleetGuard's own rules, taken from the source code.
---
## Macro fatigue index
The index looks at the last 10 minutes. It weighs yawns 0.4, time with eyes closed (PERCLOS) 0.4 and head slump 0.2. Four yawns, or eyes closed 15 percent of the time, fill their share. It needs at least 120 seconds with the face visible.
## Fatigue advisory
The advisory turns on at an index of 0.65 and off below 0.55, stays in a state for at least 60 seconds, and is not repeated within 15 minutes. While it is on, the forecast limit moves from 0.30 to 0.40 so that warnings come sooner. The driver is asked to plan a rest stop within 15 minutes.
## Yawning compared with talking
A yawn is a mouth aspect ratio of 0.60 or more held for at least 2.5 seconds with little movement. Speech and singing move the mouth quickly, so they are not counted.
