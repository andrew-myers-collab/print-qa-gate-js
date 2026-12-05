# Golden files

Each folder holds the exact output of the original tool (`print-qa-gate`, Python) for one command.
`cases.json` lists the arguments, the exit code, and the output files of each case. The tests in
`tests/golden.test.js` run the port with the same arguments and compare exit code, stdout, and stderr
with these files. JSON reports are also compared as parsed values.

How the files were made: the original ran in this folder (so the file paths in the output are relative
and use `/`) on the synthetic files in `../samples/` and `inputs/`. A backslash in a path was changed to `/`
and CRLF to LF, so the files are the same on every platform. Python 3.14 produced the output.

| Group | Cases |
|---|---|
| Clean | `clean_json`, `clean_text` (grip_ok, utensil-grip) |
| Planted defects | `defects_json`, `defects_text`, `notes_text`, `general_json`, `keyturner_text`, `braille_text`, `clamp_json` |
| Edge | `edge_unreadable_*` (empty, truncated, bad vertex, bad number, odd vertex count), `edge_degenerate_json` (faces with no area), `edge_small_bed_text`, `edge_bed_upper_x` |
| Profiles | `profiles_builtin`, `profiles_custom`, `custom_profile_json`, `custom_profile_few_samples` |
| Errors (exit 2) | `error_pro001` to `error_pro004`, `error_unknown_profile`, `error_bad_bed`, `error_missing_file` |
| Demo | `demo_text` (run in an empty folder) |

`inputs/` holds the small synthetic files that the edge and error cases need.
All data is synthetic.
