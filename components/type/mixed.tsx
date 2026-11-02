import { Fragment } from "react";
import { type MixOptions, mix } from "@/lib/mix";

type MixedProps = MixOptions & {
  text: string;
  seed: number;
};

/**
 * Display text with a few letters set in the face's italic cut
 * (lib/mix). Decoration only — whatever holds this should also carry a
 * plain copy for screen readers, or be one.
 */
export function Mixed({ text, seed, ...opts }: MixedProps) {
  return (
    <>
      {mix(text, seed, opts).map((part, i) =>
        part.mix ? (
          <span
            key={i}
            className="mix"
            style={{ marginInlineStart: `${part.l}em`, marginInlineEnd: `${part.r}em` }}
          >
            {part.text}
          </span>
        ) : (
          <Fragment key={i}>{part.text}</Fragment>
        ),
      )}
    </>
  );
}
