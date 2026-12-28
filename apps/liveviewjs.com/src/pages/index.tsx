import React from "react";
import Link from "@docusaurus/Link";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import Layout from "@theme/Layout";
import BenchmarksSection from "@site/src/components/Landing/BenchmarksSection";
import ComparisonSection from "@site/src/components/Landing/ComparisonSection";
import CopyCommandPill from "@site/src/components/Landing/CopyCommandPill";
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
          <h1 className={styles.heroTitle}>
            Real-time apps in <span className={styles.heroTitleAccent}>one TSX file.</span>
          </h1>

          <p className={styles.heroSubtitle}>
            Server-rendered TypeScript over WebSockets.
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
              className={styles.subtleHeroLink}
              to="pathname:///examples/"
              target="_self"
            >
              Examples →
            </Link>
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
    <section className={styles.bottomCta}>
      <div className={styles.bottomCtaGlow} aria-hidden="true" />
      <div className={`${styles.container} ${styles.bottomCtaInner}`}>
        <h2 id="start-building" className={styles.bottomCtaTitle}>
          Try it in 30 seconds.
        </h2>

        <div className={styles.bottomCtaCommand}>
          <CopyCommandPill
            command="npx create-liveviewjs"
            label="Copy npx create-liveviewjs command in footer"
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
          <BottomCtaSection />
        </main>
      </div>
    </Layout>
  );
}
