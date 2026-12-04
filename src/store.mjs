import {getCard} from './cards.mjs';
import {checkThreading, fitEnd, validMask} from './reed.mjs';
import {shuttles} from './shuttles.mjs';
import {insertPick} from './picks.mjs';

export const storageKey = 'thread-harbor/loom/1';

export function makeLoom(card, threading=card.loom.threading) {
  return {card,threading:checkThreading(threading),bench:shuttles(card.loom.weftColors,card.loom.initialSides),picks:[],moves:[],mask:0};
}

export function configureEnd(state,column,harness) {
  if (state.picks.length) throw new RangeError('Unweave all picks before changing the threading.');
  return {...state,threading:fitEnd(state.threading,column,harness)};
}

export function weave(state,action) {
  const move = {mask:action.mask,shuttle:action.shuttle,from:action.from};
  const next = insertPick(state.threading,state.bench,state.picks,move,state.card.goal.lifts.length);
  return {...state,...next,moves:[...state.moves,move],mask:move.mask};
}

export function replay(card,threading,moves,mask=0) {
  if (!Array.isArray(moves) || !validMask(mask)) throw new RangeError('The record has invalid loom settings.');
  const woven = moves.reduce((state,move) => weave(state,move),makeLoom(card,threading));
  return {...woven,mask};
}

export function undo(state) {
  if (!state.moves.length) return state;
  return replay(state.card,state.threading,state.moves.slice(0,-1),state.moves.at(-1).mask);
}

export function serialize(state) {
  return JSON.stringify({version:1,card:state.card.id,threading:state.threading,moves:state.moves,mask:state.mask});
}

export function restore(raw) {
  const record = JSON.parse(raw);
  if (record?.version !== 1) throw new RangeError('Expected a Thread Harbor loom record.');
  return replay(getCard(record.card),record.threading,record.moves,record.mask);
}
