import { useEffect } from "react";
import { Link, useLocation } from "@tanstack/react-router";

// The old Xbox 360 dashboard put every section on a blade. The active blade
// colours the whole screen and its tab sits at the right edge.
const BLADES = [
  { to: "/", key: "library", label: "Library" },
  { to: "/top-games", key: "top", label: "Top games" },
  { to: "/benchmarks", key: "bench", label: "Benchmarks" },
  { to: "/vr-mods", key: "mods", label: "VR mods" },
  { to: "/favorites", key: "fav", label: "Favorites" },
  { to: "/guide", key: "guide", label: "Guide" },
  { to: "/updates", key: "updates", label: "Updates" },
  { to: "/requests", key: "requests", label: "Requests" },
];

function bladeFor(pathname) {
  const path = pathname || "/";
  return (
    BLADES.filter((blade) => blade.to !== "/").find((blade) => path.startsWith(blade.to)) || BLADES[0]
  );
}

export default function BladeRail() {
  const { pathname } = useLocation();
  const active = bladeFor(pathname);

  useEffect(() => {
    document.documentElement.dataset.blade = active.key;
  }, [active.key]);

  return (
    <>
      <div className="blade-edge" aria-hidden="true">
        {active.label}
      </div>

      <nav className="blade-rail" aria-label="Blades">
        {BLADES.map((blade) => (
          <Link
            key={blade.to}
            to={blade.to}
            className="blade-tab"
            data-active={blade.key === active.key ? "true" : "false"}
          >
            <span>{blade.label}</span>
          </Link>
        ))}
      </nav>

      <div className="blade-status" aria-hidden="true">
        <span className="blade-status-item">
          <i className="blade-key blade-key-x">✕</i>
          Sign out
        </span>
        <span className="blade-status-item">
          Select
          <i className="blade-key blade-key-a">A</i>
        </span>
      </div>
    </>
  );
}
