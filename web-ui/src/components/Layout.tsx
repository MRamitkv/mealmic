import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../auth";

export default function Layout() {
  const { user, logout } = useAuth();
  return (
    <>
      <header className="topbar">
        <span className="brand">MealMic</span>
        <nav>
          <NavLink to="/today">Today</NavLink>
          <NavLink to="/log">Log</NavLink>
          <NavLink to="/exercise" end={false}>
            Exercise
          </NavLink>
          <NavLink to="/profile">Profile</NavLink>
        </nav>
        <span className="who">
          <span className="muted">{user?.display_name}</span>
          <button type="button" className="link" onClick={logout}>
            Log out
          </button>
        </span>
      </header>
      <main>
        <Outlet />
      </main>
    </>
  );
}
