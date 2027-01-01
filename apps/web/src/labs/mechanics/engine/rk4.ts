export type VectorState = number[];
export type Derivative = (time: number, state: VectorState) => VectorState;

/** Un pas RK4 générique, sans allocation de état intermédiaire inutilisée. */
export function rk4Step(derivative: Derivative, time: number, state: VectorState, dt: number): VectorState {
  if (state.length === 0) throw new Error('Un état RK4 ne peut pas être vide.');
  if (!Number.isFinite(dt) || dt <= 0) throw new Error('Le pas RK4 doit être strictement positif.');
  const k1 = derivative(time, state);
  const state2 = state.map((value, index) => value + dt * (k1[index] ?? 0) / 2);
  const k2 = derivative(time + dt / 2, state2);
  const state3 = state.map((value, index) => value + dt * (k2[index] ?? 0) / 2);
  const k3 = derivative(time + dt / 2, state3);
  const state4 = state.map((value, index) => value + dt * (k3[index] ?? 0));
  const k4 = derivative(time + dt, state4);
  return state.map((value, index) => value + dt / 6 * (
    (k1[index] ?? 0) + 2 * (k2[index] ?? 0) + 2 * (k3[index] ?? 0) + (k4[index] ?? 0)
  ));
}

export const rungeKutta4 = rk4Step;
