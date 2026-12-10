import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import styles from "./page.module.css";

const appStoreUrl = "https://apps.apple.com/it/app/barber-dragons/id6839249536";
const androidApkUrl = "https://github.com/alessandropetricciuolo/dnd-manager/releases/download/android-v1.0.2-15/Barber-and-Dragons-Android-1.0.2-15.apk";

export const metadata: Metadata = {
  title: "L’app per iPhone e Android",
  description: "Scarica Barber & Dragons e porta con te le sessioni, la scheda del tuo personaggio e le tue campagne di D&D.",
  robots: { index: false },
};

export default function MobileLaunchPage() {
  return (
    <div className={styles.landing}>
      <header className={styles.masthead}>
        <div className={styles.frame}>
          <Link className={styles.brand} href="/">
            <Image src="/logo.png" alt="Barber & Dragons, vai al sito" width={126} height={66} unoptimized />
          </Link>
        </div>
      </header>

      <main>
        <section className={styles.hero} aria-labelledby="launch-title">
          <div className={styles.scene} aria-hidden="true">
            <Image src="/hero-tabletop.jpg" alt="" fill priority sizes="(max-width: 760px) 100vw, 75vw" />
          </div>

          <div className={`${styles.frame} ${styles.heroContent}`}>
            <p className={styles.kicker}>L’app per iPhone e Android</p>
            <h1 id="launch-title">Barber <span>&amp; Dragons</span></h1>
            <p className={styles.promise}>La tua campagna, anche fuori dal tavolo.</p>
            <p className={styles.intro}>
              Ritrova le prossime sessioni e la scheda del tuo personaggio. Accedi con il tuo account Barber &amp; Dragons.
            </p>

            <div className={styles.downloads} aria-label="Scarica l’app">
              <a className={`${styles.download} ${styles.apple}`} href={appStoreUrl}>
                <Image src="/app-mobile/app-store-it.svg" alt="Scarica su App Store" width={167} height={56} unoptimized />
              </a>
              <a className={`${styles.download} ${styles.android}`} href={androidApkUrl}>
                <Image src="/app-mobile/android-robot.svg" alt="" width={29} height={17} unoptimized />
                <span>
                  <small>Android</small>
                  Scarica l’APK
                </span>
              </a>
            </div>

            <p className={styles.event}><strong>Evento di lancio</strong><span>Data in via di definizione</span></p>
          </div>
        </section>

        <section className={`${styles.frame} ${styles.guide}`} aria-labelledby="start-title">
          <h2 id="start-title">Prima di giocare</h2>
          <div>
            <h3>Su iPhone</h3>
            <p>Installa Barber &amp; Dragons dall’App Store e accedi con il tuo account.</p>
          </div>
          <div>
            <h3>Su Android</h3>
            <p>Apri il file APK appena scaricato. Se Android lo chiede, autorizza l’installazione per il browser da cui l’hai scaricato.</p>
          </div>
        </section>
      </main>

      <footer className={`${styles.frame} ${styles.footer}`}>
        <div className={styles.footerLinks}>
          <Link href="/support">Assistenza</Link>
          <Link href="/privacy">Privacy</Link>
        </div>
        <p lang="en">
          The Android robot is reproduced from work created and shared by Google and used according to terms described in the{" "}
          <a href="https://creativecommons.org/licenses/by/3.0/">Creative Commons 3.0 Attribution License</a>.
        </p>
      </footer>
    </div>
  );
}
