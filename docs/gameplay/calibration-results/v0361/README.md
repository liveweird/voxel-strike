# v0.36.1 hosted browser follow-up

GitHub Quality run [50686644302](https://github.com/liveweird/voxel-strike/actions/runs/50686644302) for v0.36.0 passed static checks/unit tests, Firefox, and Chromium shard 1. Chromium shard 2 passed 28 of 30 scenarios. Two scenarios failed after retries.

- The tactical-map clarity scenario at 1280×720, seed 67, recorded correct map and legend containment but insufficient separation from the mission panel. The added battlefield wording took a third line of the mission kicker. [Hosted failure screenshot](hosted-v036-tactical-map-before.png).
- The independent training-layout test exhausted the 60-second total timeout on both attempts. Trace inspection shows that navigation and startup completed, all three viewport sequences reached the final Resume flight check, and every assertion with a recorded result passed. The first attempt's last successful focus assertion ended about 61 seconds after the first page creation; the retry reached the final focus assertion at about 61.5 seconds before the timeout. The 90-second total timeout leaves a bounded margin on the hosted software renderer; per-action assertions and their timeouts are retained.

The published v0.36.0 tag and assets remain immutable. The patch preserves generator/rules/save identities and corrects the HUD presentation and browser test timing.

The targeted training layout rerun against the deployed v0.36.0 production image passed in 27.5 seconds using the pinned Chromium container and the revised total timeout.

A pinned Chromium run against deployed v0.36.0 reproduced the 1280×720 separation failure with matching map/legend measurements; 1024×600 passed (1 failed and 1 passed in 25.3 seconds). The patch shortens the mission header size wording to Compact or Expanded while retaining the selector and active size diagnostics. The final candidate passed both tactical-map clarity tests in 42.8 seconds, checking compact and expanded seed 67 at 1280×720 and 1024×600, including the original four-pixel separation requirement and legacy legend behavior. [Compact 1280×720](tactical-map-compact-1280x720.png) · [Expanded 1280×720](tactical-map-expanded-1280x720.png).
