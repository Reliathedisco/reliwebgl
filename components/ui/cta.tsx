/**
 * The one control.
 *
 * There is no nav. There is this, bottom-right, from the first frame to the
 * last, and it opens a mail. Everything else on the page is scene or
 * writing.
 */
export function Cta() {
  return (
    <a
      href="mailto:support@reli.studio?subject=A%20project"
      className="cta fixed bottom-6 right-6 z-[60] md:bottom-8 md:right-8"
    >
      Start a project
    </a>
  );
}
