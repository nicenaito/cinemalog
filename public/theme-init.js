// 描画前にテーマを当て、ライト表示のちらつきを防ぐ(hooks/useTheme.tsx と同じ規則)
(() => {
  let theme = "dark";
  try {
    const stored = localStorage.getItem("cinehako-theme");
    if (stored === "dark" || stored === "light" || stored === "system") theme = stored;
  } catch {}
  if (theme === "system") theme = matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  document.documentElement.classList.toggle("dark", theme === "dark");
  document.documentElement.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]').content = theme === "dark" ? "#0D3F4C" : "#0D4656";
})();
