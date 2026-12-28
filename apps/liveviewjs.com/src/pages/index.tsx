import React from "react";
import Link from "@docusaurus/Link";
import useDocusaurusContext from "@docusaurus/useDocusaurusContext";
import Layout from "@theme/Layout";
import BenchmarksSection from "@site/src/components/Landing/BenchmarksSection";
import DeployAnywhereSection from "@site/src/components/Landing/DeployAnywhereSection";
import FaultRecoverySection from "@site/src/components/Landing/FaultRecoverySection";
import FormValidationSection from "@site/src/components/Landing/FormValidationSection";
import GitHubStarButton from "@site/src/components/Landing/GitHubStarButton";
import InstallSwitcher from "@site/src/components/Landing/InstallSwitcher";
import MultiplayerSection from "@site/src/components/Landing/MultiplayerSection";
import TinyDiffsSection from "@site/src/components/Landing/TinyDiffsSection";
import UploadsSection from "@site/src/components/Landing/UploadsSection";
import ZeroLatencySection from "@site/src/components/Landing/ZeroLatencySection";
import styles from "./index.module.css";

function HeroSection(): JSX.Element {
  return (
    <header className={styles.hero}>
      <div className={styles.container}>
        <div className={styles.heroInner}>
          <h1 className={styles.heroTitle}>
            An{" "}
            <span className={styles.stampGroup}>
              <span className={styles.stamp}>insanely fast</span>,
            </span>{" "}
            <span className={styles.stamp}>batteries-included</span> web framework.
          </h1>

          <p className={styles.heroSubtitle}>
            Real-time by default, with built-in form validation, progressive file uploads,
            multiplayer, and tiny wire updates with zero API boilerplate.
          </p>

          <InstallSwitcher />

          <div className={styles.heroActions}>
            <GitHubStarButton />
            <Link className={styles.monoActionLink} to="/docs/quick-starts/project-setup">
              Get Started ↗
            </Link>
            <Link className={styles.monoActionLink} to="/playground">
              Playground ↗
            </Link>
            <Link className={styles.monoActionLink} to="pathname:///examples/" target="_self">
              27 Examples ↗
            </Link>
          </div>
        </div>
      </div>
    </header>
  );
}

function CloserSection(): JSX.Element {
  return (
    <section className={styles.closer}>
      <div className={styles.container}>
        <h2 className={styles.closerTitle}>Start shipping with LiveViewJS.</h2>
        <InstallSwitcher />
        <div className={styles.heroActions}>
          <GitHubStarButton />
          <Link className={styles.monoActionLink} to="/docs/quick-starts/project-setup">
            Get Started ↗
          </Link>
          <Link className={styles.monoActionLink} to="/playground">
            Playground ↗
          </Link>
          <Link className={styles.monoActionLink} to="pathname:///examples/" target="_self">
            Browse all 27 Examples ↗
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
      title={`${siteConfig.title}: An insanely fast, batteries-included web framework`}
      description="Real-time by default, with built-in form validation, progressive file uploads, multiplayer, and tiny wire updates with zero API boilerplate."
    >
      <div className={styles.page}>
        <HeroSection />
        <main>
          <BenchmarksSection />
          <TinyDiffsSection />
          <FormValidationSection />
          <MultiplayerSection />
          <UploadsSection />
          <ZeroLatencySection />
          <FaultRecoverySection />
          <DeployAnywhereSection />
          <CloserSection />
        </main>
      </div>
    </Layout>
  );
}
