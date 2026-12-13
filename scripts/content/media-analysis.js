// What the AI button analyzes: the page video (video-analysis.js, frames
// sampled along its timeline) or the page image (ai-analysis.js). The
// choice is page.js getAnalysisTarget(). No DOM.
import { LOG_PREFIX } from "../shared/constants.js";
import { getAnalysisTarget } from "./page.js";
import { canStopAnalysis, startAnalysis, stopAnalysis } from "./ai-analysis.js";
import { startVideoAnalysis } from "./video-analysis.js";

/** The AI button: stops a running video analysis, otherwise analyzes the page video or image. */
export function toggleMediaAnalysis() {
  if (canStopAnalysis()) {
    stopAnalysis();
    return;
  }
  const target = getAnalysisTarget();
  if (target?.kind === "video") startVideoAnalysis(target.video).catch((error) => console.error(`${LOG_PREFIX} Video analysis failed unexpectedly.`, error));
  else startAnalysis();
}
