import { useEffect } from "react";
import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from "react-router";
import { useOnline } from "../offline";
import { useMe } from "../queries";
import { Toasts } from "./toast";

const Logo = () => (
  <svg viewBox="0 0 34 30" className="logo-mark" aria-hidden="true">
    <circle cx="12" cy="11" r="8.500" />
    <circle cx="22" cy="11" r="8.500" />
    <circle cx="17" cy="19" r="8.500" />
  </svg>
);

export function Shell() {
  const { data: me } = useMe();
  const { pathname } = useLocation();
  const member = me && !me.is_guest;
  const online = useOnline();

  /** A section stays lit on every page that belongs to it. */
  const current = (paths: string[]) =>
    paths.some((p) => pathname === p || pathname.startsWith(`${p}/`)) ? { className: "active", "aria-current": "page" as const } : {};

  useEffect(() => {
    // Tell screen readers and keyboards that a new page is here.
    if (!pathname.startsWith("/admin/")) document.getElementById("main")?.focus({ preventScroll: true });
  }, [pathname]);

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className={pathname === "/" ? "top top-over" : "top"}>
        <Link to="/" className="logo" viewTransition>
          <Logo />
          FitPlan
        </Link>
        <nav className="nav" aria-label="Main">
          <NavLink to="/today" viewTransition>Today</NavLink>
          <NavLink to="/plan" viewTransition>Plan</NavLink>
          <Link to="/library" {...current(["/library", "/movements"])} viewTransition>Library</Link>
          <Link to="/progress" {...current(["/progress", "/diary"])} viewTransition>Progress</Link>
          {me?.role === "admin" && <NavLink to="/admin" className={({ isActive }) => `nav-wide${isActive ? " active" : ""}`} viewTransition>Admin</NavLink>}
          <NavLink to="/account" viewTransition>{member ? "Account" : "Settings"}</NavLink>
        </nav>
        {!member && <Link to="/login" className="button button-chalk top-sign-in" viewTransition>Sign in</Link>}
      </header>
      {!online && <p className="offline-bar" role="status">You're offline. You can look around, but changes won't save.</p>}
      <main id="main" tabIndex={-1}>
        <Outlet />
      </main>
      <footer className="foot">
        <p>FitPlan is a planning tool, not medical advice. Talk to a doctor before a big change in how you exercise.</p>
        <nav aria-label="More">
          <Link to="/movements" viewTransition>Movements</Link>
          <Link to="/coach" viewTransition>Coach</Link>
          <Link to="/breathe" viewTransition>Breathe</Link>
          <Link to="/example" viewTransition>Example week</Link>
          <Link to="/fourth-dimension" viewTransition>The fourth dimension</Link>
          <Link to="/privacy" viewTransition>Privacy</Link>
        </nav>
      </footer>
      <Toasts />
      <ScrollRestoration />
    </>
  );
}
