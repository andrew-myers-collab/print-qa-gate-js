# print-qa-gate-js

[![ci](https://github.com/andrew-myers-collab/print-qa-gate-js/actions/workflows/ci.yml/badge.svg)](https://github.com/andrew-myers-collab/print-qa-gate-js/actions/workflows/ci.yml)

Volunteers who print assistive devices get STL files of mixed quality. A bad file wastes filament or
gives a weak part, and the person who prints it is often not the person who designed it.
`printgate` checks one STL file (or a folder of them) against a device profile: mesh health, size,
fit on the print bed, likely inch units, number of separate pieces, and minimum wall thickness.
It prints PASS, PASS WITH NOTES, or FAIL with plain-language text a volunteer can act on.
It never changes the input files.

This is a JavaScript (Node 22) port of `print-qa-gate`, which is written in Python. It has the same
rules, rule IDs, message text, rounding, and exit codes, so you can compare the two implementations on
the same data.

> A PASS means the file passed these checks. It does not mean the device is safe or fits the user.
> This tool is not a medical device.

## Quick start

Node 22 or later. No dependency, nothing to install.

```
node bin/cli.js demo                                     # write 10 samples to demo-out/ and check them
node bin/cli.js check samples/grip_ok.stl --profile utensil-grip
node bin/cli.js check samples --profile utensil-grip --format json -o report.json
node bin/cli.js profiles                                 # list profiles and limits
node bin/cli.js generate my-samples                      # write the synthetic samples again
node --test                                              # run the tests
```

`npm run demo` and `npm test` do the same as the first and last command.

Exit codes: `0` every file is PASS or PASS WITH NOTES, `1` at least one FAIL, `2` usage error,
unknown profile, or a profile file that fails validation. `demo` exits `0` even though 7 samples fail
on purpose.

## Sample output

Real output of `node bin/cli.js demo` (3 of 10 blocks shown):

```
demo-out/grip_notes.stl: PASS WITH NOTES
  [WALL002 warning] Some walls are close to the lower limit.
  What it means: The walls pass, but some are only a little thicker than the minimum.
  What to do: Print with solid walls and full fill. Look for cracks after printing.
  Data: min wall 2.20 mm at face 0 (note below 2.40 mm)

demo-out/grip_ok.stl: PASS

demo-out/grip_thin.stl: FAIL
  [WALL001 error] Walls are too thin.
  What it means: Some walls are thinner than this device type needs. Thin walls can break or fail to print.
  What to do: Ask the designer for thicker walls. Do not print this file as it is.
  Data: min wall 0.80 mm at face 40 (limit 2.00 mm)

10 file(s): 1 PASS, 2 PASS WITH NOTES, 7 FAIL
```

On Windows the paths print with a backslash. The JSON report (`--format json`) has one object per file
with `file`, `result`, `triangles`, `bbox` (`[minx, miny, minz, maxx, maxy, maxz]`), `size`,
`volume_mm3`, `shells`, `min_wall_mm`, and `findings`, plus a `summary` with `pass`, `notes`, and
`fail` counts. The text is byte for byte the same as the original, including the `.0` of whole floats.

## Profiles

All lengths are mm. Sizes are compared after sorting, so any print orientation is allowed.

| Profile | max_size | min_size | min_wall | warn_wall | max_shells |
|---|---|---|---|---|---|
| utensil-grip | 160, 60, 60 | 40, 15, 15 | 2.0 | 2.4 | 1 |
| key-turner | 130, 50, 30 | 40, 15, 4 | 2.0 | 2.4 | 1 |
| braille-label | 200, 60, 8 | 20, 10, 1.0 | 0.8 | 1.2 | 400 |
| wheelchair-clamp | 120, 80, 80 | 20, 15, 15 | 3.0 | 4.0 | 2 |
| general | 200, 200, 200 | 5, 5, 0.5 | 1.2 | 1.6 | 50 |

These limits are project defaults for synthetic examples, not rules from any standard.

To add a profile, copy `src/profiles.json`, add an entry, and pass the file with `--profiles`:

```json
{"profiles": [
  {"name": "cup-handle", "description": "Clip-on handle for a mug",
   "max_size": [120, 60, 40], "min_size": [40, 20, 10], "min_wall": 2.5, "warn_wall": 3.0,
   "max_shells": 1, "wall_samples": 2000}
]}
```

Fields: `name`, `description`, `max_size` and `min_size` (3 numbers each), `min_wall` (> 0),
`warn_wall` (>= `min_wall`), `max_shells` (integer >= 1), `wall_samples` (optional, default 2000).
A bad profile file stops the run with exit code 2 and one of these IDs:
PRO001 missing field, PRO002 wrong type or range, PRO003 a min size above the max size, PRO004
`warn_wall` below `min_wall`.

## Checks

| ID | Severity | Title |
|---|---|---|
| MESH001 | error | The file cannot be read. |
| MESH002 | error | The surface has holes. |
| MESH003 | error | Some surfaces meet in a bad way. |
| MESH004 | error | Some surfaces face the wrong way. |
| MESH005 | warning | Some surfaces have no area. |
| MESH006 | error | The part is inside out. |
| SIZE001 | error | The part is too large for this device type. |
| SIZE002 | error | The part is too small for this device type. |
| SIZE003 | error | The part does not fit on the print bed. |
| UNIT001 | warning | The file may be in inches. |
| WALL001 | error | Walls are too thin. |
| WALL002 | warning | Some walls are close to the lower limit. |
| SHELL001 | warning | The file has more separate pieces than expected. |

Technical meaning: MESH002 = open edges (an edge used by 1 face); MESH003 = non-manifold edges
(3 or more faces); MESH004 = two faces walk one edge the same way; MESH005 = area < 1e-9 mm2 or two
welded corners equal; MESH006 = closed and consistent but signed volume < 0. The full "What it
means" and "What to do" text of each ID is in `src/messages.js`.

Result: FAIL if any error, PASS WITH NOTES if only warnings, else PASS.

## Wall thickness method and its limits

1. Corners are welded on a 1e-5 mm grid.
2. Faces are sampled with stride `ceil(n / wall_samples)`.
3. For each sampled face, a ray starts at the centroid, moved 1e-4 mm inward, and runs along the
   inward normal (taken from the winding order).
4. The nearest hit on any triangle (both sides count, Moller-Trumbore test) within
   `L = 2 * warn_wall` is the local wall thickness. A uniform grid of cell size `L` gives the
   candidate triangles.
5. No hit within `L` counts as thick enough. `min_wall_mm` is the smallest hit, or `null`.

Limits: the ray only measures straight through the part along the face normal, so a thin feature hit
at a steep angle can read thicker than it is. Sampling can miss a small thin spot on a dense mesh.
The check does not run when the surface has holes (MESH002) or bad edges (MESH003), because the
inside of the part is not defined there. On an inside-out file the rays point outward and usually
find nothing.

## Design notes

- CommonJS, no dependency. One file per concern in `src/`: `stl.js` (reader and writer), `mesh.js`
  (weld, edges, shells, volume), `wall.js` (ray and grid), `checks.js` (rules), `profiles.js`,
  `report.js`, `samples.js`, `cli.js`.
- Binary STL is detected when the file size equals `84 + 50 * count`; anything else is read as
  ASCII `vertex` lines. A truncated binary file therefore fails as MESH001.
- Edges are keyed by (lower id, higher id) and count uses and walk direction per face. A face with
  two equal welded corners is counted as degenerate and left out of the edge and piece counts.
- Pieces (shells) are a union-find over faces that share an edge.
- Size, bed, and inch checks compare sorted extents, so a part may be turned 90 degrees in any way.
- UNIT001 fires when the part times 25.4 fits `max_size` and its longest side is below `min_size[0]`.
- JavaScript has one number type. `src/format.js` gives the text of `%.2f`, `%g`, and Python `repr`
  and rounds an exact tie to the even digit, so numbers print as in the original.
- A profile file read keeps the difference between `2` and `2.0` (the JSON reviver reads the source
  text of a number, Node 22), because the original rejects `2.0` for `max_shells` (PRO002).
- The golden tests compare the port with the output of the original (see `golden/README.md`).

## Differences from the original

- Not ported: HTML output (`--format html`, `-o report.html`) and the HTML style sheet. The option
  gives exit 2 with a message.
- Not ported: abbreviations of long options (for example `--prof`). Use the full name. `--name=value`
  and `-ofile` work.
- The usage and error text of the option parser is not the text of Python `argparse`. The exit code
  is the same (2).
- `inf` and `nan` are not accepted as a number in `--bed` or in an ASCII STL vertex. The original
  accepts them in `--bed` and stops with a Python error on a `nan` vertex.
- The text of a "cannot read profile file" error and of an unreadable STL file (MESH001 data) comes
  from Node, not from Python, when the cause is an operating system error or invalid JSON.
- Generated sample files have the same triangles as the original files. The unit normal that is
  stored in each facet can differ in the sign of a zero (`-0` or `0`) for the box samples, because
  Python uses whole numbers there. No check reads the stored normal.
- The profile file ships as `src/profiles.json` (the original has it in `printgate/`).
- The test suite is new (Node test runner); the 43 Python tests are not translated line by line.

## Samples

`samples/` holds the synthetic files that `generate` writes (tubes use 48 segments):

| File | What it is | Expected IDs (utensil-grip) |
|---|---|---|
| grip_ok.stl | tube, outer 30, inner 20, length 100 | none (PASS) |
| grip_thin.stl | wall 0.8 | WALL001 |
| grip_notes.stl | wall 2.2 | WALL002 |
| grip_open.stl | one end triangle removed | MESH002 |
| grip_inches.stl | grip_ok scaled by 1/25.4 | SIZE002, UNIT001, WALL001 |
| grip_huge.stl | length 400 | SIZE001, SIZE003 |
| grip_flipped.stl | all faces reversed | MESH006 |
| fin.stl | 20 mm cube with a two-sided fin on one edge | MESH003, MESH004, SIZE002 |
| two_parts.stl | two 20 x 20 x 60 bars, 10 mm apart | SHELL001 |
| ascii_cube.stl | ASCII 20 mm cube | SIZE002 (PASS under `general`) |

## Tests

```
node --test
```

The tests cover 26 golden cases (output of the original), every rule ID (fires and does not fire),
profile validation, the STL reader, the number text helpers, exit codes, input errors, folder order,
the `-o` file, and the demo.

## Limits

- Input is binary or ASCII STL only. No OBJ or 3MF.
- No repair, slicing, support or overhang analysis.
- No strength, load, safety, or fit claims. No judgment of clinical fit.
- Folder input is not recursive.

All data is synthetic.

## License

MIT. See `LICENSE`.
