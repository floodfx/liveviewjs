import React from "react";
import Link from "@docusaurus/Link";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import Layout from "@theme/Layout";
import BenchmarksSection from "@site/src/components/Landing/BenchmarksSection";
import ComparisonSection from "@site/src/components/Landing/ComparisonSection";
import CopyCommandPill from "@site/src/components/Landing/CopyCommandPill";
import DeveloperExperienceSection from "@site/src/components/Landing/DeveloperExperienceSection";
import HeroPreview from "@site/src/components/Landing/HeroPreview";
import RuntimesSection from "@site/src/components/Landing/RuntimesSection";
import ShowcaseSection from "@site/src/components/Landing/ShowcaseSection";
import styles from "./index.module.css";

function HeroSection(): JSX.Element {
  return (
    <header className={styles.hero}>
      <div className={styles.heroGlow} aria-hidden="true" />
      <div className={`${styles.container} ${styles.heroGrid}`}>
        <div className={styles.heroCopy}>
          <div className={styles.heroEyebrow}>
            <span className={styles.heroEyebrowDot} aria-hidden="true" />
            <span>Phoenix LiveView 1.2.18 Wire Parity · TypeScript &amp; TSX</span>
          </div>

          <h1 className={styles.heroTitle}>
            Real-time apps in <span className={styles.heroTitleAccent}>one TSX file.</span>
          </h1>

          <p className={styles.heroSubtitle}>
            Build rich, interactive web applications with server-rendered TSX over WebSockets —
            zero client state sync, tiny keyed DOM diffs, and one codebase across{" "}
            <strong>Node.js, Bun, Cloudflare Workers, and Browser WASM</strong>.
          </p>

          <CopyCommandPill
            command="npx create-liveviewjs"
            label="Copy npx create-liveviewjs command"
            variant="hero"
          />

          <div className={styles.heroCtas}>
            <Link className={styles.primaryButton} to="/docs/quick-starts/project-setup">
              Get Started →
            </Link>
            <Link className={styles.ghostButton} to="/playground">
              Open Playground
            </Link>
            <Link
              className={styles.ghostButton}
              to="pathname:///examples/"
              target="_self"
            >
              27 Live Demos →
            </Link>
          </div>

          <div className={styles.heroFacts}>
            <span className={styles.heroFact}>46 KB fixed client runtime</span>
            <span className={styles.heroFactSep} aria-hidden="true">
              ·
            </span>
            <span className={styles.heroFact}>7.3 µs p50 server diff</span>
            <span className={styles.heroFactSep} aria-hidden="true">
              ·
            </span>
            <span className={styles.heroFact}>Zero REST / GraphQL glue</span>
          </div>
        </div>

        <div className={styles.heroPreviewCol}>
          <HeroPreview />
        </div>
      </div>
    </header>
  );
}

function BottomCtaSection(): JSX.Element {
  return (
    <section className={styles.bottomCta} aria-labelledby="start-building">
      <div className={styles.bottomCtaGlow} aria-hidden="true" />
      <div className={`${styles.container} ${styles.bottomCtaInner}`}>
        <span className={styles.bottomCtaEyebrow}>Start in 30 seconds</span>
        <h2 id="start-building" className={styles.bottomCtaTitle}>
          Ship real-time UI without maintaining a second app in the browser.
        </h2>
        <p className={styles.bottomCtaSubtitle}>
          Scaffold a typed Node, Bun, Cloudflare Workers, or static WASM project with one command —
          or dive straight into the interactive documentation.
        </p>

        <div className={styles.bottomCtaCommand}>
          <CopyCommandPill
            command="npx create-liveviewjs"
            label="Copy scaffold command in footer banner"
            variant="cta"
          />
        </div>

        <div className={styles.bottomCtaButtons}>
          <Link className={styles.primaryButton} to="/docs/quick-starts/project-setup">
            Get Started →
          </Link>
          <Link className={styles.ghostButton} to="/playground">
            Open Playground
          </Link>
          <Link className={styles.ghostButton} to="/docs/overview/introduction">
            Read the Docs
          </Link>
          <Link
            className={styles.ghostButton}
            to="pathname:///examples/"
            target="_self"
          >
            Browse 27 Live Demos
          </Link>
        </div>
      </div>
    </section>
  );
}

export default function Home(): JSX.Element {
  const { siteConfig } = useDocusaurusContext();

  return (
    <Layout
      title={`${siteConfig.title} — Real-time apps in one TSX file`}
      description={siteConfig.tagline}
    >
      <div className={styles.page}>
        <HeroSection />
        <main>
          <ComparisonSection />
          <BenchmarksSection />
          <ShowcaseSection />
          <RuntimesSection />
          <DeveloperExperienceSection />
          <BottomCtaSection />
        </main>
      </div>
    </Layout>
  );
}
