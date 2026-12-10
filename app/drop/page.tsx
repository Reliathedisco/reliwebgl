import styles from "./drop.module.css";

// Change these two if you want replies to go elsewhere.
const EMAIL = "support@reli.studio";
const SPOTS = "Two January spots";

const mailto = `mailto:${EMAIL}?subject=${encodeURIComponent("3D Product Drop")}&body=${encodeURIComponent(
  "Hi Shirrel,\n\nBrand:\nStore URL:\nProduct I'd like in 3D:\nLaunch date (if any):\n"
)}`;

export const metadata = {
  title: "3D Product Drop | Reli Studio",
  description:
    "Your hero product as a scroll-driven 3D moment on your Shopify store. $1,000 flat, live in 7 days, all over email.",
};

export default function DropPage() {
  return (
    <main className={styles.page}>
      <section className={styles.hero}>
        <p className={styles.eyebrow}>Reli Studio · {SPOTS}</p>
        <h1 className={styles.title}>3D Product Drop</h1>
        <p className={styles.lead}>
          Your hero product as a scroll-driven 3D moment on your Shopify store. The thing people
          screenshot and share before a launch.
        </p>
        <div className={styles.facts}>
          <span>$1,000 flat</span>
          <span>Live in 7 days</span>
          <span>All over email, no calls</span>
        </div>
        <a className={styles.cta} href={mailto}>
          Email me your product
        </a>
      </section>

      <section className={styles.block}>
        <h2 className={styles.h2}>What you get</h2>
        <ul className={styles.list}>
          <li>One scroll-driven 3D section, built into your Shopify theme</li>
          <li>A 3D model made from your product photos (or your own 3D file)</li>
          <li>Smooth on desktop and mobile</li>
          <li>
            <strong>Bonus:</strong> a 15-second vertical video of it for Instagram and TikTok
          </li>
        </ul>
      </section>

      <section className={styles.block}>
        <h2 className={styles.h2}>How it works</h2>
        <ol className={styles.steps}>
          <li>
            <span className={styles.n}>01</span>
            <div>
              <h3>Send photos</h3>
              <p>4–6 clear shots of the product. A 3D file works too.</p>
            </div>
          </li>
          <li>
            <span className={styles.n}>02</span>
            <div>
              <h3>Preview in 3 days</h3>
              <p>A working version on a private link, for your notes.</p>
            </div>
          </li>
          <li>
            <span className={styles.n}>03</span>
            <div>
              <h3>Live by day 7</h3>
              <p>You approve, I install it on your store, and it&apos;s yours.</p>
            </div>
          </li>
        </ol>
      </section>

      <section className={styles.block}>
        <h2 className={styles.h2}>Price and guarantee</h2>
        <p className={styles.body}>
          $1,000 flat: $500 to start, $500 when you approve the preview. If you don&apos;t love the
          preview, you don&apos;t pay the second half, and you keep the video.
        </p>
        <a className={styles.cta} href={mailto}>
          Claim a January spot
        </a>
      </section>

      <footer className={styles.footer}>
        <span>Shirrel Ziv · Creative developer, Los Angeles</span>
        {/* a full load, so the opening plays from its preloader */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/">Awwwards Honorable Mention: see the site</a>
      </footer>
    </main>
  );
}
