// Runs before the first paint so the saved theme never flashes.
try {
  const theme = localStorage.getItem("fitplan-theme");
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
  const motion = localStorage.getItem("fitplan-motion");
  if (motion === "full" || motion === "reduced") document.documentElement.dataset.motion = motion;
} catch {}
