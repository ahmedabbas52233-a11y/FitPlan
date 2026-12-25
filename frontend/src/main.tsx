import "@fontsource-variable/anybody/standard.css";
import "@fontsource-variable/hanken-grotesk/index.css";
import "./styles.css";

import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { Account } from "./pages/Account";
import { Breathe } from "./pages/Breathe";
import { Diary } from "./pages/Diary";
import { Dimension } from "./pages/Dimension";
import { Coach } from "./pages/Coach";
import { ConfirmEmail, Forgot, Login, Register, Reset } from "./pages/Auth";
import { Example } from "./pages/Example";
import { Home } from "./pages/Home";
import { Library } from "./pages/Library";
import { Crash, NotFound, Privacy } from "./pages/Misc";
import { MovementGuide, Movements } from "./pages/Movements";
import { Plan } from "./pages/Plan";
import { Progress } from "./pages/Progress";
import { Session } from "./pages/Session";
import { Today } from "./pages/Today";
import { Welcome } from "./pages/Welcome";
import { startOfflineSupport } from "./offline";
import { queryClient } from "./queries";
import { Shell } from "./ui/Shell";

const admin = () => import("./pages/Admin");

const router = createBrowserRouter([
  {
    element: <Shell />,
    errorElement: <Crash />,
    children: [
      { index: true, element: <Home /> },
      { path: "welcome", element: <Welcome /> },
      { path: "today", element: <Today /> },
      { path: "plan", element: <Plan /> },
      { path: "library", element: <Library /> },
      { path: "movements", element: <Movements /> },
      { path: "movements/:key", element: <MovementGuide /> },
      { path: "breathe", element: <Breathe /> },
      { path: "fourth-dimension", element: <Dimension /> },
      { path: "coach", element: <Coach /> },
      { path: "example", element: <Example /> },
      { path: "diary", element: <Diary /> },
      { path: "progress", element: <Progress /> },
      { path: "account", element: <Account /> },
      { path: "login", element: <Login /> },
      { path: "register", element: <Register /> },
      { path: "forgot", element: <Forgot /> },
      { path: "reset", element: <Reset /> },
      { path: "confirm", element: <ConfirmEmail /> },
      { path: "privacy", element: <Privacy /> },
      {
        path: "admin",
        lazy: async () => ({ Component: (await admin()).AdminLayout }),
        children: [
          { index: true, lazy: async () => ({ Component: (await admin()).Overview }) },
          { path: "library", lazy: async () => ({ Component: (await admin()).SharedLibrary }) },
          { path: "members", lazy: async () => ({ Component: (await admin()).Members }) },
          { path: "log", lazy: async () => ({ Component: (await admin()).Log }) },
        ],
      },
      { path: "*", element: <NotFound /> },
    ],
  },
  { path: "session/:id", element: <Session />, errorElement: <Crash /> },
]);

startOfflineSupport();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
