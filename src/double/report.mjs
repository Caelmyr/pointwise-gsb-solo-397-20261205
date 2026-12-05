import {entry, goal, plan, requiredTies, reinforcementTie, threading, warpColors} from './spec.mjs';
import {boardContext, interlayerBoard, inspectTie} from './inspect.mjs';
import {findRoute} from './needle.mjs';
import {evaluate} from './orders.mjs';

// The download holds the real woven picks, knots, needle routes and verdicts.
export function buildReport(state) {
  const board = boardContext(state);
  const soft = findRoute(board, 'soft');
  const rigid = findRoute(board, 'rigid');
  const verdict = evaluate(state);
  return {
    workshop: 'Thread Harbor · Double Harbor needle-check card',
    generatedAt: new Date().toISOString(),
    threading,
    warpColors,
    prescribedPlan: plan.map(step => ({...step})),
    weaving: state.picks.map(pick => ({
      pick: pick.number,
      band: pick.band + 1,
      layer: pick.layer,
      shuttle: pick.shuttle,
      color: pick.color,
      liftedHarness: pick.mask,
      from: pick.from,
      to: pick.to,
      raisedEnds: pick.upper.map((raised, end) => raised ? end + 1 : null).filter(Boolean),
      loweredEnds: pick.upper.map((raised, end) => raised ? null : end + 1).filter(Boolean),
    })),
    knots: state.ties.map(tie => inspectTie(state, tie.col, tie.band)),
    requiredTies: requiredTies.map(tie => ({...tie})),
    reinforcementTie: {...reinforcementTie},
    needle: {
      entry: {...entry},
      goal: {...goal},
      softRoute: route(soft),
      rigidRoute: route(rigid),
      manualSession: state.needle,
    },
    ticket: {
      active: state.order,
      verdict: {
        pass: verdict.pass,
        clothDone: verdict.clothDone,
        missingRequiredTies: verdict.missingRequired,
        reinforcedKnit: verdict.reinforced,
        acceptedNeedle: verdict.needle,
      },
    },
    interlayer: interlayerBoard(state).map(row => row?.map(cell => cell && ({
      col: cell.col, band: cell.band, tied: cell.tie,
      upperEnd: cell.upper.end + 1, upperColor: cell.upper.color, upperWeft: cell.upper.weftColor,
      lowerEnd: cell.lower.end + 1, lowerColor: cell.lower.color, lowerWeft: cell.lower.weftColor,
    }))),
  };
}

function route(result) {
  return {
    reachable: result.reachable,
    reason: result.reason ?? null,
    blockers: result.blockers ?? [],
    path: result.path
      ? result.path.map(step => step.head ? {head: step.head} : {holes: step.holes, direction: step.direction})
      : null,
  };
}

export function downloadReport(state) {
  const report = buildReport(state);
  const blob = new Blob([JSON.stringify(report, null, 2)], {type: 'application/json'});
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `double-harbor-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
