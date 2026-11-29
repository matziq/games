import { test } from "node:test";
import assert from "node:assert/strict";
import { questions, difficultyRanges } from "./questions.mjs";
import { ROUNDS, newMatch, validMatch, answer, advance, scores } from "./logic.mjs";

test("a four-player match has 80 unique questions and exactly 20 turns each", () => {
  assert.ok(questions.length >= 80);
  assert.equal(new Set(questions.map(q => q[1])).size, questions.length);
  for (const q of questions) assert.equal(new Set(q.slice(2)).size, 4);
  const state = newMatch(["Ada", "Bea", "Cal", "Dee"], "hard", () => 0.37);
  assert.equal(new Set(state.order).size, 80);
  for (let i = 0; i < 80; i++) {
    assert.equal(answer(state, i % 4 === 0 ? 0 : 1), true);
    assert.equal(answer(state, 0), false);
    const restored = JSON.parse(JSON.stringify(state));
    assert.equal(validMatch(restored), true);
    assert.equal(advance(state), true);
  }
  assert.equal(state.cursor, 4 * ROUNDS);
  assert.deepEqual(scores(state), [20, 0, 0, 0]);
  assert.equal(answer(state, 0), false);
  assert.equal(advance(state), false);
  assert.equal(validMatch(JSON.parse(JSON.stringify(state))), true);
});
test("hard matches draw from 200 questions with broad topics and default names", () => {
    const [start,end]=difficultyRanges.hard;
    assert.equal(end-start,200);
    assert.ok(new Set(questions.slice(start,end).map(q=>q[0])).size>=18);
    const state = newMatch(["", "B", "", "D"], undefined, () => 0.5);
    assert.equal(state.difficulty,"hard");
    assert.deepEqual(state.players, ["Player 1", "B", "Player 3", "D"]);
    assert.equal(new Set(state.order).size, 80);
    assert.ok(state.order.every(i => i >= start && i < end));
    assert.equal(validMatch(JSON.parse(JSON.stringify(state))), true);
    assert.throws(()=>newMatch(["A"],"easy"),/hard/);
    assert.throws(()=>newMatch(["A"],"medium"),/hard/);
});
test("legacy easy, medium, hard and classic saves keep answers and question indexes", () => {
  for(const level of ["easy","medium","hard",undefined]){
    const state=newMatch(["A"]);
    const [start]=difficultyRanges[level || "medium"];
    state.order=Array.from({length:20},(_,i)=>start+i);
    if(level)state.difficulty=level;else delete state.difficulty;
    state.cursor=3;state.answers=[0,1,0,2];
    assert.equal(validMatch(state),true);
    const restored=JSON.parse(JSON.stringify(state));
    assert.equal(advance(restored),true);
    assert.deepEqual(scores(restored),[2]);
    assert.equal(restored.cursor,4);
    assert.deepEqual(restored.order,state.order);
  }
});
test("rejects malformed saved games and invalid player counts", () => {
  assert.throws(() => newMatch([]));
  assert.throws(() => newMatch(["1", "2", "3", "4", "5"]));
  const state = newMatch(["A"]);
  state.order[1] = state.order[0];
  assert.equal(validMatch(state), false);
});
