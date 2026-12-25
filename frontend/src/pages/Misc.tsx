import { Link, useRouteError } from "react-router";
import { usePageTitle } from "../ui/kit";

export function NotFound() {
  usePageTitle("Page not found");
  return (
    <div className="page">
      <h1>There's no page here</h1>
      <p className="lead">The address may be mistyped, or the page has moved.</p>
      <Link to="/today" className="button">Go to today</Link>
    </div>
  );
}

export function Crash() {
  console.error(useRouteError());
  return (
    <main className="page">
      <h1>This page stopped working</h1>
      <p className="lead">Your plan is safe. Reload to carry on.</p>
      <button type="button" className="button" onClick={() => location.reload()}>Reload</button>
    </main>
  );
}

export function Privacy() {
  usePageTitle("Privacy");
  return (
    <div className="page prose">
      <h1>Privacy</h1>
      <h2>What is stored</h2>
      <p>Your plan, diary notes, the activities you build and your weekly goal. With an account, also your name, your email and a scrambled form of your password that can't be turned back.</p>
      <h2>Cookies</h2>
      <p>One cookie keeps your plan open in this browser. There are no advertising or analytics cookies. Your theme and motion choices stay on your device.</p>
      <h2>Who can see it</h2>
      <p>Only you see your diary and your own activities. Admins see totals, your name and email, and a log of sign-ins and account changes.</p>
      <h2>The coach</h2>
      <p>The coach page says whether it uses an AI service. If it does, your message, the names of your activities and this week's minutes are sent to that service to get an answer. Your name, email and diary notes are not. FitPlan doesn't store what you type there.</p>
      <h2>On this device</h2>
      <p>Pages you have opened are kept so they work offline. They are removed when you sign out.</p>
      <h2>Leaving</h2>
      <p>You can download everything or delete it at any time in <Link to="/account">settings</Link>. Deleting is immediate.</p>
    </div>
  );
}
