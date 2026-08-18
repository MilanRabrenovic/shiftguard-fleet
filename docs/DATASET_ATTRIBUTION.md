# Dataset calibration and attribution

ShiftGuard operates only on a sandboxed digital twin. Its baseline ranges and cooling-degradation signatures are calibrated against measured hydraulic test-rig telemetry from the UCI **Condition monitoring of hydraulic systems** dataset. Intervention outcomes remain explicitly simulated.

## Source

Helwig, N., Pignanelli, E., & Schütze, A. (2015). *Condition monitoring of hydraulic systems* [Dataset]. UCI Machine Learning Repository. <https://doi.org/10.24432/C5CW21>

- Dataset page: <https://archive.ics.uci.edu/dataset/447/condition+monitoring+of+hydraulic+systems>
- License: Creative Commons Attribution 4.0 International (CC BY 4.0)
- Source size: 2,205 measured, 60-second hydraulic test-rig cycles

## Derived calibration artifact

[`fixtures/shiftguard/uci-hydraulic-calibration.json`](../fixtures/shiftguard/uci-hydraulic-calibration.json) contains aggregate statistics only. It does not include the 73 MB source archive or raw sensor cycles.

The selected subset contains 30 stable cycles: 10 each for 100%, 20%, and 3% cooler-condition labels. Valve switching is optimal, pump leakage is absent, and accumulator pressure is optimal in all selected cycles. This isolates cooler degradation as far as the dataset labels permit.

For each condition, the artifact records cycle-mean statistics for PS6 pressure, TS2 temperature, VS1 vibration, FS2 flow, virtual cooling efficiency, and virtual cooling power. ShiftGuard maps the measured condition-to-healthy ratios onto its synthetic M-04 baseline.

## Boundary

The measured data calibrates reference ranges and degradation direction/magnitude. It does not validate ShiftGuard's recovery decisions, action policy, intervention effectiveness, or future telemetry. Those remain deterministic digital-twin simulations and are labelled accordingly in the product.
