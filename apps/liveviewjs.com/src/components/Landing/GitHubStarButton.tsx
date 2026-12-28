import React, { useEffect, useState } from "react";
import { REPO_STARS } from "@site/src/generated/repoMeta";
import styles from "../../pages/index.module.css";

const CACHE_KEY = "lv_gh_stars_v2";

export default function GitHubStarButton(): JSX.Element {
  const [stars, setStars] = useState<number>(REPO_STARS);

  useEffect(() => {
    if (typeof window === "undefined" || typeof fetch !== "function") {
      return;
    }

    // Seed from last known localStorage count so repeat loads don't regress
    // while the fresh GitHub API request is in flight.
    try {
      const cached = window.localStorage.getItem(CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as { stars?: unknown };
        if (typeof parsed.stars === "number" && Number.isFinite(parsed.stars)) {
          setStars(Math.max(REPO_STARS, parsed.stars));
        }
      }
    } catch {
      // Ignore storage access issues
    }

    const controller = new AbortController();
    fetch("https://api.github.com/repos/floodfx/liveviewjs", {
      signal: controller.signal,
      cache: "no-store",
      headers: { Accept: "application/vnd.github+json" },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { stargazers_count?: unknown } | null) => {
        if (data && typeof data.stargazers_count === "number") {
          setStars(data.stargazers_count);
          try {
            window.localStorage.setItem(
              CACHE_KEY,
              JSON.stringify({ stars: data.stargazers_count, ts: Date.now() })
            );
          } catch {
            // Ignore storage quota issues
          }
        }
      })
      .catch(() => {
        // Keep build-time / localStorage fallback when offline or rate-limited
      });
    return () => controller.abort();
  }, []);

  return (
    <a
      className={styles.starButton}
      href="https://github.com/floodfx/liveviewjs"
      target="_blank"
      rel="noopener noreferrer"
    >
      <svg
        className={styles.starIcon}
        viewBox="0 0 16 16"
        width="14"
        height="14"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M8 .25a.75.75 0 0 1 .673.418l1.882 3.815 4.21.612a.75.75 0 0 1 .416 1.279l-3.046 2.97.719 4.192a.751.751 0 0 1-1.088.791L8 12.347l-3.766 1.98a.75.75 0 0 1-1.088-.79l.72-4.194L.818 6.374a.75.75 0 0 1 .416-1.28l4.21-.611L7.327.668A.75.75 0 0 1 8 .25Z" />
      </svg>
      <span>Star on GitHub</span>
      <span className={styles.starCount} data-testid="github-star-count">
        {stars.toLocaleString("en-US")}
      </span>
    </a>
  );
}
