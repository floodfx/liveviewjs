import React from "react";
import Link from "@docusaurus/Link";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import Layout from "@theme/Layout";
import BenchmarksSection from "@site/src/components/Landing/BenchmarksSection";
import ComparisonSection from "@site/src/components/Landing/ComparisonSection";
import HeroPreview from "@site/src/components/Landing/HeroPreview";
import InstallSwitcher from "@site/src/components/Landing/InstallSwitcher";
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
            Interactive web apps.
            <br />
            <span className={styles.heroTitleAccent}>Half the architecture.</span>
          </h1>

          <p className={styles.heroSubtitle}>
            Less complex, smaller, and faster — keep UI and state together on the server and send only what changed.
          </p>

          <InstallSwitcher variant="hero" />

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
          <InstallSwitcher variant="cta" />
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
      title={`${siteConfig.title} — Interactive web apps. Half the architecture.`}
      description={siteConfig.tagline}
    >
      <div className={styles.page}>
        <HeroSection />
        <main>
          <BenchmarksSection />
          <ComparisonSection />
          <ShowcaseSection />
          <RuntimesSection />
          <BottomCtaSection />
        </main>
      </div>
    </Layout>
  );
}
