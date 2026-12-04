# Complete match export

In Match insights, choose Export → All match data (CSV) or All match data (JSON).
Both include the full saved match regardless of the selected set. The existing
Scouted points and Official PBP CSV options remain compact, set-filtered tables.

The complete export includes original scouting events and touches, official
context, scoring methodology and player performance, the published vision
manifest, tracking frames (including any published pose, ball and confidence
fields), movement samples, and the current shot map including excluded contacts.
New fields in these source records are retained automatically.

Vision data is the published analysis selected by the report: the longest
completed analysis of the latest ready uploaded video. It does not claim to
contain unpublished worker files or historical analyses of other videos.
No published analysis is explicitly marked unavailable. Failed tracking or
movement reads and incomplete shot maps stop the export instead of producing
a file that looks complete. Partial analysis retains its original coverage.

CSV has columns `section,path,record_index,record_type,value_json`. Paths use
JSON Pointer escaping; array items get one record each, with their zero-based
index. The final column is JSON, preserving nested fields, nulls, booleans,
numbers, empty collections and Unicode. CSV readers must parse quoted cells
before parsing `value_json`. It is a heterogeneous data export, not one row per
point; repeated summary views must not be counted as new observations.

The file contains export definitions for joins, timebases, coordinates and
quality limitations. For an LLM: ask it to inspect definitions and coverage
first, join shots using rally/player IDs, distinguish inferred/provisional
positions from observations, and report missing data instead of treating it as
zero. Detailed frame exports can exceed a tool's upload/context limits; JSON
retains the same data in its original hierarchy.
