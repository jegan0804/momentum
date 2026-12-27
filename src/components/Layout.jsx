import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/authContext";

export default function Layout({ children }) {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();

  function handleSignOut() {
    signOut();
    navigate("/auth");
  }

  return (
    <div className="layout">
      <nav className="navbar">
        <div className="navbar-brand">Momentum</div>

        <div className="navbar-links">
          <NavLink
            to="/dashboard"
            className={({ isActive }) =>
              `navbar-link${isActive ? " active" : ""}`
            }
          >
            Dashboard
          </NavLink>

          <NavLink
            to="/analytics"
            className={({ isActive }) =>
              `navbar-link${isActive ? " active" : ""}`
            }
          >
            Analytics
          </NavLink>
        </div>

        <div className="navbar-user">
          <span className="navbar-email">{user?.username || user?.email}</span>

          <button
            className="navbar-signout"
            onClick={handleSignOut}
          >
            Sign out
          </button>
        </div>
      </nav>

      <main className="main-content">{children}</main>
    </div>
  );
}