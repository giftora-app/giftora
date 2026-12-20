"use client";

import { useEffect, useState } from "react";

export default function HomeThemeToggle() {
  const [darkMode, setDarkMode] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem("giftora_customer_theme") === "dark";
    setDarkMode(saved);
    document.body.classList.toggle("giftora-home-dark", saved);
  }, []);

  function toggleTheme() {
    setDarkMode((current) => {
      const next = !current;
      localStorage.setItem("giftora_customer_theme", next ? "dark" : "light");
      document.body.classList.toggle("giftora-home-dark", next);
      return next;
    });
  }

  return (
    <button
      className="home-theme-toggle"
      type="button"
      onClick={toggleTheme}
      aria-label={darkMode ? "Switch to White Mode" : "Switch to Black Mode"}
      title={darkMode ? "White Mode" : "Black Mode"}
    >
      {darkMode ? "☀️" : "🌙"}
    </button>
  );
}
