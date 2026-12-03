import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";

/** Renders `element` at `path` with router state, plus a probe route that shows where navigation went. */
export function renderAt(element: ReactElement, path: string, state?: unknown, routePath = path) {
  function Probe() {
    const loc = useLocation();
    return <pre data-testid="probe">{JSON.stringify({ path: loc.pathname, state: loc.state })}</pre>;
  }
  return render(
    <MemoryRouter initialEntries={[{ pathname: path, state }]}>
      <Routes>
        <Route path={routePath} element={element} />
        <Route path="*" element={<Probe />} />
      </Routes>
    </MemoryRouter>,
  );
}

export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
