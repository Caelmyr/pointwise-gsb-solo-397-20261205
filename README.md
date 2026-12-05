# Thread Harbor

Serve this directory over localhost with `python3 -m http.server 8000 --bind 127.0.0.1` and open port 8000. No install or network resources are required. Run the model tests with `node --test`.

Use a sample card to set the threading and pick target. Select one or more harnesses, choose a shuttle and its current edge, then insert the next pick. The cloth stores each crossing and the parked positions after every pass. Inspect front and back, then select a crossing to see its yarn. A sample checks its front color pattern, the floating yarn on both faces and each shuttle's resting edge. Save and open preserve the loom and its pick history in the current browser.

## Double Harbor needle-check card

Choose **Double Harbor · needle-check** from the sample-card menu for the double-layer sample. Eight warp ends split into an upper layer (ends 1–4) and a lower layer (ends 5–8); corresponding ends still share one harness, and each pair is one column on the needle chart. Weave four bands, each as an upper weft (shuttle A, harnesses 1–2–1–2, from the left) followed by a lower weft (shuttle B, harnesses 3–4–3–4, from the right). Both shuttles return to their real starting edges. Each layer records only its own four rising and falling ends and the original yarn colors.

Knots are never inferred from matching colors: after both wefts of a band are woven you may tie a column, which cinches the two real layers only inside that cell and becomes a point a needle cannot pass. Selecting a knot looks up its warp pair and the band's two original wefts. The two outer cloth faces stay available for comparison.

The needle board is a zero-based 4×4 interlayer, with required knots at (0,0) and (2,1), the mouth at the left of band 2 (cell (0,2)) and the goal at (3,1); either needle tip reaching the goal counts. The soft one-cell probe steps one cell along a band or column. The rigid two-hole gauge occupies two adjacent cells, must fit as a whole on every step, and can turn 90° only on its first hole when the entire swept lower-right 2×2 is empty — a blocked swept corner refuses the turn even when both end poses fit. Bands that are not really woven can never be used as a passage. Hand-walk either needle step by step, or run **Check any route** to search the same mill record for a valid path. With the two required knots both needles pass; adding the reinforcement knot at (3,3) still leaves a soft route but sweeps the rigid gauge's turn, so its whole route fails and no automatic check falls back to the soft probe.

Three work orders are checked independently on the same weaving: standard (either needle may pass), rigid (the two-hole gauge must pass), and reinforced (third knot plus a soft passage). Save/open, knot undo, weft undo, and a JSON download of the real wefts, knots, needle routes and verdict are all included. Run the model tests, including the double-layer rules, with `node --test`.
