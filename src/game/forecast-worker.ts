import {
  forecast,
  sampleSize,
  summarize,
  type Forecast,
  type Outcomes,
  type Scenario,
} from './forecast.ts'
import { forecastFight, type FightResult } from './forecast-fight.ts'
import { selectValley } from './yard.ts'
import type { Rules } from './tuning.ts'

export type Query = {
  mapSeed?: number
  id: number
  scenario: Scenario
  rules: Rules
  live?: Rules
  simulate: boolean
}
export type Result =
  | { id: number; preview: Forecast; baseline: Forecast }
  | { id: number; progress: number }
  | {
      id: number
      outcomes: Outcomes
      baseline: Outcomes
      fight: FightResult
      liveFight: FightResult
    }

// Evaluating a season of offers can involve thousands of route checks.
// Keep that work away from both the renderer and the multiplayer clock.
let current = 0
onmessage = ({ data }: MessageEvent<Query>) => {
  const { id, scenario, rules, live, simulate } = data
  selectValley(data.mapSeed)
  current = id
  // A player can press Simulate before the previous preview reply.
  // Supply a matching chart on every request, even the first simulation.
  const preview = forecast(scenario, rules)
  postMessage({ id, preview, baseline: live ? forecast(scenario, live) : preview } satisfies Result)
  if (!simulate) return
  const samples: Forecast[] = [],
    baseline: Forecast[] = []
  function batch() {
    if (id !== current) return
    for (let n = 0; n < 4 && samples.length < sampleSize; n++) {
      // Compare the same order seeds and crew pace on both sides.
      const seed = 73 + samples.length * 7919
      samples.push(forecast(scenario, rules, seed, true))
      if (live) baseline.push(forecast(scenario, live, seed, true))
    }
    if (samples.length < sampleSize) {
      postMessage({ id, progress: samples.length } satisfies Result)
      setTimeout(batch, 0)
    } else {
      postMessage({ id, progress: sampleSize } satisfies Result)
      const outcomes = summarize(samples)
      const fight = forecastFight(scenario, rules)
      const liveFight = live ? forecastFight(scenario, live) : fight
      postMessage({
        id,
        outcomes,
        baseline: live ? summarize(baseline) : outcomes,
        fight,
        liveFight,
      } satisfies Result)
    }
  }
  batch()
}
