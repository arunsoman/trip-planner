kimi-k2.5:cloud",# Project: SkyGuide Trip Planner
## Goal
Build a high-integrity CLI tool that provides weather-aware travel recommendations. The system should take a destination and date, consult a (mocked) weather service, and return a structured packing list and safety advice.

## Technical Context
- **Runtime**: Node.js (TypeScript)
- **Primary Logic**:
    - `WeatherService`: Fetches daily forecasts (Mocked).
    - `RecommendationEngine`: Maps weather states (Sunny, Rainy, Snow, Wind) to packing items.
    - `SafetyValidator`: Checks for extreme weather alerts (Hurricanes, Heatwaves).

## Acceptance Criteria
1.  **Weather Mapping**: If the forecast includes "Rain", the packing list MUST include "Umbrella" and "Waterproof Boots".
2.  **Safety Guardrail**: If the temperature is > 40°C or < -10°C, the response must include a "High Risk" warning.
3.  **Data Integrity**: Use a robust TypeScript interface for the `TripPlan` response.
4.  **Testability**: Achieve > 80% coverage using Vitest/Jest.

## Constraints
- No external API calls (mock the weather data).
- The "packing list" should be deduplicated (e.g., don't list "Sunglasses" twice if it's sunny for 2 days).
- Use local-first memory (sqlite/json) if persistence is needed for "Favorite Cities".

## High Risk Items (For Analyst)
- **Edge Case**: Date in the past (should return an error).
- **Injection**: City name sanitization (prevent path traversal if city name is used for file lookups).
- **Error Handling**: Graceful degradation if the "Weather Service" returns null or malformed data.

