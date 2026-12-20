// Lets JSX use the custom elements from microinteractions.dev
import type { DetailedHTMLProps, HTMLAttributes } from "react";

type CustomElementProps = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "worm-dots": CustomElementProps;
      "hold-to-confirm": CustomElementProps;
    }
  }
}
