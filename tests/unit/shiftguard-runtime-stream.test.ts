import {describe, expect, it} from "vitest";
import {parsePlannerRecommendationFromStream} from "@shadow-moc/google";

const recommendation = {
  selectedOptionId: "option-shift",
  rankedOptionIds: ["option-shift"],
  rationale: "The earlier lower-impact intervention failed measured verification.",
  evidenceIds: ["ev-pressure", "ev-temperature"],
  memoryIds: ["8019077500707536896"],
  rejectedOptions: []
};

describe("managed Planner stream parsing", () => {
  it("finds the schema-valid Planner result even when a later coordinator text event exists", () => {
    const payload = [
      `data: ${JSON.stringify({content: {parts: [{text: JSON.stringify(recommendation)}]}})}`,
      `data: ${JSON.stringify({content: {parts: [{text: "Deterministic policy must authorize the selected option."}]}})}`,
      "data: [DONE]"
    ].join("\n");
    expect(parsePlannerRecommendationFromStream(payload)).toEqual(recommendation);
  });

  it("fails closed when the stream contains prose but no valid structured recommendation", () => {
    const payload = `data: ${JSON.stringify({content: {parts: [{text: "Choose the first option."}]}})}`;
    expect(() => parsePlannerRecommendationFromStream(payload)).toThrow(/no valid PlannerRecommendation/);
  });
});
